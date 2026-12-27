//! Reading and changing data on a MySQL session.

use crate::error::{AppError, AppResult};
use crate::drivers::binary_takes_text;
use crate::features::{app, cell_edit};
use crate::model::*;
use crate::sqlgen::{self, Dialect};
use mysql_async::prelude::*;
use mysql_async::{Column, Conn, Row, Value as MyValue};
use std::time::Instant;
use super::values::*;
use super::MysqlSession;

impl MysqlSession {
    pub async fn server_info(&self) -> AppResult<ServerInfo> {
        let mut c = self.conn().await?;
        let row: Option<(String, Option<String>)> = c.query_first("SELECT VERSION(), DATABASE()").await?;
        let (version, db) = row.unwrap_or_default();
        Ok(ServerInfo { version: format!("MySQL {version}"), current_database: db })
    }

    pub async fn select_page(&self, mut req: PageRequest) -> AppResult<QueryResult> {
        req.database = self.db(req.database.as_deref()).map(str::to_string);
        let sql = sqlgen::select_page_sql(Dialect::Mysql, &req);
        let mut c = self.conn().await?;
        let mut res = self.run_tracked(&mut c, &sql, req.limit as usize).await?;
        res.statement = Some(sql);
        Ok(res)
    }

    /// Most common values of a column (filter suggestions)
    pub async fn common_values(&self, database: Option<&str>, table: &str, column: &str, limit: usize) -> AppResult<Vec<serde_json::Value>> {
        let sql = sqlgen::common_values_sql(Dialect::Mysql, self.db(database), None, table, column, limit);
        let mut c = self.conn().await?;
        let res = self.run_tracked(&mut c, &sql, limit).await?;
        Ok(res.rows.into_iter().filter_map(|r| r.into_iter().next()).collect())
    }

    pub async fn count(&self, mut req: PageRequest) -> AppResult<u64> {
        req.database = self.db(req.database.as_deref()).map(str::to_string);
        let sql = sqlgen::count_sql(Dialect::Mysql, &req);
        let mut c = self.conn().await?;
        // tracked, so Cancel stops a slow count on a big table too
        let id = c.id();
        let n: Option<u64> = self.tracked(id, c.query_first(sql)).await?;
        Ok(n.unwrap_or(0))
    }

    pub async fn execute(&self, database: Option<&str>, sql: &str, max_rows: usize) -> AppResult<Vec<QueryResult>> {
        let mut c = self.conn().await?;
        if let Some(db) = self.db(database) {
            c.query_drop(format!("USE {}", Dialect::Mysql.quote_ident(db))).await?;
        }
        let mut results = Vec::new();
        for st in sqlgen::split_statements(sql) {
            match self.run_tracked(&mut c, &st.text, max_rows).await {
                Ok(mut res) => {
                    res.statement = Some(st.text);
                    results.push(res);
                }
                // nothing ran yet: a plain error, as for a single statement
                Err(e) if results.is_empty() => return Err(e),
                // keep the results so far, show the error as the result of this statement, and stop
                Err(e) => {
                    results.push(QueryResult::failed(st.text, e.to_string()));
                    break;
                }
            }
        }
        Ok(results)
    }

    /// Runs one statement inside a READ ONLY transaction, limited to readonly::TIMEOUT.
    pub async fn select_read_only(&self, database: Option<&str>, sql: &str, max_rows: usize) -> AppResult<QueryResult> {
        let timeout = crate::readonly::TIMEOUT;
        // `FROM user` with database `mysql` would read mysql.user without naming it
        crate::readonly::blocked_place(crate::model::Engine::Mysql, self.db(database), None)?;
        let mut c = self.conn().await?;
        if let Some(db) = self.db(database) {
            c.query_drop(format!("USE {}", Dialect::Mysql.quote_ident(db))).await?;
        }
        // MySQL only; MariaDB ignores it (the tokio timeout below still applies)
        let _ = c.query_drop(format!("SET SESSION MAX_EXECUTION_TIME = {}", timeout.as_millis())).await;
        c.query_drop("START TRANSACTION READ ONLY").await?;
        let thread_id = c.id();
        // Untracked on purpose: dropping run_tracked on timeout would leave this thread id in `running`,
        // and a later editor cancel() would then KILL QUERY an unrelated query on the pooled connection.
        let res = match tokio::time::timeout(timeout + std::time::Duration::from_secs(2), run_query(&mut c, sql, max_rows, Some(self))).await {
            // 3024 = MAX_EXECUTION_TIME reached: same message as the other timeout paths
            Ok(Err(AppError::Mysql(mysql_async::Error::Server(e)))) if e.code == 3024 => {
                Err(AppError::Timeout(format!("the query ran longer than {} s", timeout.as_secs())))
            }
            Ok(r) => r,
            Err(_) => {
                if let Ok(mut killer) = self.conn().await {
                    let _ = killer.query_drop(format!("KILL QUERY {thread_id}")).await;
                }
                Err(AppError::Timeout(format!("the query ran longer than {} s", timeout.as_secs())))
            }
        };
        let _ = c.query_drop("ROLLBACK").await;
        let _ = c.query_drop("SET SESSION MAX_EXECUTION_TIME = 0").await;
        res
    }

    pub async fn apply_changes(&self, database: Option<&str>, table: &str, changes: ChangeSet) -> AppResult<u64> {
        let db = self.db(database).map(str::to_string);
        let statements = sqlgen::change_set_statements(Dialect::Mysql, db.as_deref(), None, table, &changes, &Default::default())?;
        let mut c = self.conn().await?;
        let mut tx = c.start_transaction(Default::default()).await?;
        let binary: Vec<String> = tx
            .exec(
                format!(
                    "SELECT COLUMN_NAME FROM information_schema.COLUMNS
                     WHERE TABLE_SCHEMA = COALESCE(?, DATABASE()) AND TABLE_NAME = ? AND DATA_TYPE IN ({BINARY_TYPES})"
                ),
                (&db, table),
            )
            .await?;
        refuse_binary(&changes, &binary)?;
        let mut total = 0u64;
        for st in &statements {
            let params: Vec<MyValue> = st.params.iter().map(json_to_mysql).collect();
            tx.exec_drop(st.sql.as_str(), params).await?;
            total += tx.affected_rows();
        }
        tx.commit().await?;
        Ok(total)
    }

    /// Stops queries started by this session (KILL QUERY on a separate connection):
    /// those of one tab with `owner`, else all of them.
    pub async fn cancel(&self, owner: Option<&str>) -> AppResult<()> {
        let ids: Vec<u32> = self
            .running
            .lock()
            .map(|r| r.iter().filter(|(_, o)| owner.is_none() || o.as_deref() == owner).map(|(id, _)| *id).collect())
            .unwrap_or_default();
        if ids.is_empty() {
            return Ok(());
        }
        let mut c = self.conn().await?;
        for id in ids {
            let _ = c.query_drop(format!("KILL QUERY {id}")).await;
        }
        Ok(())
    }

    async fn run_tracked(&self, c: &mut Conn, sql: &str, max_rows: usize) -> AppResult<QueryResult> {
        let id = c.id();
        self.tracked(id, run_query(c, sql, max_rows, Some(self))).await
    }

    /// Runs `work` with server thread `id` in `running` (owned by the current tab, see `owner`),
    /// so cancel() can KILL QUERY it. The entry goes away even when `work` is dropped half way.
    async fn tracked<T>(&self, id: u32, work: impl std::future::Future<Output = T>) -> T {
        struct Entry<'a>(&'a MysqlSession, u32);
        impl Drop for Entry<'_> {
            fn drop(&mut self) {
                if let Ok(mut r) = self.0.running.lock() {
                    if let Some(i) = r.iter().position(|(x, _)| *x == self.1) {
                        r.remove(i);
                    }
                }
            }
        }
        if let Ok(mut r) = self.running.lock() {
            r.push((id, crate::owner::current()));
        }
        let _entry = Entry(self, id);
        work.await
    }
}

/// Runs one statement and reads at most `max_rows` rows. With `killer`, a result that is longer is stopped
/// on the server (KILL QUERY from a second connection) instead of being read to the end and thrown away.
async fn run_query(c: &mut Conn, sql: &str, max_rows: usize, killer: Option<&MysqlSession>) -> AppResult<QueryResult> {
    let start = Instant::now();
    let thread_id = c.id();
    let mut qr = c.query_iter(sql).await?;
    let cols: Vec<Column> = qr.columns_ref().to_vec();
    if cols.is_empty() {
        let affected = qr.affected_rows();
        qr.drop_result().await?;
        return Ok(QueryResult { affected_rows: Some(affected), elapsed_ms: start.elapsed().as_millis() as u64, ..Default::default() });
    }
    let columns: Vec<ResultColumn> = cols
        .iter()
        .map(|col| ResultColumn { name: col.name_str().to_string(), type_name: type_name(col) })
        .collect();
    let mut rows = Vec::new();
    let mut truncated = false;
    while let Some(row) = qr.next().await? {
        if rows.len() >= max_rows {
            truncated = true;
            break;
        }
        let row: Row = row;
        let values = row.unwrap();
        rows.push(values.iter().zip(cols.iter()).map(|(v, col)| mysql_to_json(v, col)).collect());
    }
    if truncated {
        if let Some(s) = killer {
            if let Ok(mut k) = s.conn().await {
                let _ = k.query_drop(format!("KILL QUERY {thread_id}")).await;
            }
        }
        // what the server already sent still has to be read; after the kill it ends with "interrupted"
        while let Ok(Some(_)) = qr.next().await {}
    }
    Ok(QueryResult { columns, rows, affected_rows: None, elapsed_ms: start.elapsed().as_millis() as u64, truncated, ..Default::default() })
}

/// Column types the grid gets as a cut `0x…` preview (`is_binary` in values.rs)
const BINARY_TYPES: &str = "'tinyblob', 'blob', 'mediumblob', 'longblob', 'binary', 'varbinary', 'bit', 'geometry', 'point', 'linestring',
    'polygon', 'multipoint', 'multilinestring', 'multipolygon', 'geomcollection', 'geometrycollection'";

/// Writing the preview of a binary value back would replace its content, and matching rows by it finds none.
/// Only text is refused: NULL, keywords and the true / false of a BIT(1) checkbox are real values.
fn refuse_binary(changes: &ChangeSet, binary: &[String]) -> AppResult<()> {
    let find = |row: &RowValues| row.iter().find(|(col, v)| v.is_string() && binary.contains(col)).map(|(col, _)| col.clone());
    let refused = |row: cell_edit::Row| !binary_takes_text(app::Engine::Mysql, row);
    let updates = changes.updates.iter().map(|u| &u.values).filter(|_| refused(cell_edit::Row::Existing));
    let inserts = changes.inserts.iter().filter(|_| refused(cell_edit::Row::New));
    if let Some(col) = updates.chain(inserts).find_map(find) {
        return Err(AppError::msg(format!("Column \"{col}\" is binary: binary values can't be edited in the grid.")));
    }
    if let Some(col) = changes.updates.iter().map(|u| &u.key).chain(&changes.deletes).find_map(find) {
        return Err(AppError::msg(format!("The key column \"{col}\" is binary: rows of this table can't be edited in the grid.")));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    //! Run with a MySQL server: ROWLINE_TEST_MYSQL="host:port:user:password:database"
    use super::*;
    use super::super::test_support::*;
    use std::time::Duration;
    use serde_json::json;

    #[tokio::test]
    async fn applies_default_and_now_values() {
        let Some((s, db)) = session().await else { return };
        s.execute(Some(&db), "DROP TABLE IF EXISTS rowline_expr_test; CREATE TABLE rowline_expr_test (id INT PRIMARY KEY, note VARCHAR(20) DEFAULT 'dflt', at DATETIME NULL); INSERT INTO rowline_expr_test VALUES (1, 'x', NULL)", 10)
            .await
            .unwrap();
        let changes: ChangeSet = serde_json::from_value(json!({
            "updates": [{ "key": {"id": 1}, "values": {"note": {"$expr": "DEFAULT"}, "at": {"$expr": "CURRENT_TIMESTAMP"}} }],
            "inserts": [{ "id": 2, "note": {"$expr": "DEFAULT"} }]
        }))
        .unwrap();
        s.apply_changes(Some(&db), "rowline_expr_test", changes).await.unwrap();
        let res = s.execute(Some(&db), "SELECT note, at IS NOT NULL, TIMESTAMPDIFF(SECOND, at, NOW()) < 60 FROM rowline_expr_test ORDER BY id", 10).await.unwrap();
        assert_eq!(res[0].rows[0], vec![json!("dflt"), json!(1), json!(1)]);
        assert_eq!(res[0].rows[1][0], json!("dflt"));
        s.execute(Some(&db), "DROP TABLE rowline_expr_test", 10).await.unwrap();
    }

    #[tokio::test]
    async fn a_failing_statement_keeps_the_results_before_it() {
        let Some((s, db)) = session().await else { return };
        let res = s.execute(Some(&db), "SELECT 1; SELECT 2; SELECT * FROM rowline_test_missing; SELECT 4", 10).await.unwrap();
        assert_eq!(res.len(), 3, "stops after the error");
        assert_eq!((res[0].rows[0][0].clone(), res[1].rows[0][0].clone()), (json!(1), json!(2)));
        assert_eq!(res[2].statement.as_deref(), Some("SELECT * FROM rowline_test_missing"));
        assert_eq!(res[2].error.as_deref(), Some(format!("ERROR 1146 (42S02): Table '{db}.rowline_test_missing' doesn't exist").as_str()));
        assert!(s.execute(Some(&db), "SELECT * FROM rowline_test_missing", 10).await.is_err());
    }

    #[tokio::test]
    async fn bit_1_is_0_or_1_and_takes_numbers() {
        let Some((s, db)) = session().await else { return };
        let t = "rowline_t_bit";
        s.execute(Some(&db), &format!("DROP TABLE IF EXISTS {t}; CREATE TABLE {t} (id INT PRIMARY KEY, flag BIT(1), bits BIT(8)); INSERT INTO {t} VALUES (1, b'1', b'101'), (2, b'0', b'0'), (3, NULL, NULL)"), 1)
            .await
            .unwrap();
        let read = format!("SELECT flag, bits FROM {t} ORDER BY id");
        let r = s.execute(Some(&db), &read, 10).await.unwrap();
        assert_eq!(r[0].rows, vec![vec![json!(1), json!("0x05")], vec![json!(0), json!("0x00")], vec![json!(null), json!(null)]]);
        let changes: ChangeSet = serde_json::from_value(json!({ "updates": [
            { "key": {"id": 1}, "values": {"flag": 0, "bits": 6} },
            { "key": {"id": 2}, "values": {"flag": 1} }
        ] }))
        .unwrap();
        assert_eq!(s.apply_changes(None, t, changes).await.unwrap(), 2);
        let r = s.execute(Some(&db), &read, 10).await.unwrap();
        assert_eq!(r[0].rows[..2], [vec![json!(0), json!("0x06")], vec![json!(1), json!("0x00")]]);
        s.execute(Some(&db), &format!("DROP TABLE {t}"), 1).await.unwrap();
    }

    #[tokio::test]
    async fn read_only_transaction_blocks_writes() {
        let Some((s, db)) = session().await else { return };
        s.execute(Some(&db), "DROP TABLE IF EXISTS rowline_ro_test; CREATE TABLE rowline_ro_test (id INT PRIMARY KEY); INSERT INTO rowline_ro_test VALUES (1)", 10)
            .await
            .unwrap();
        // skip the SQL check on purpose: the transaction itself must refuse
        let err = s.select_read_only(Some(&db), "DELETE FROM rowline_ro_test", 10).await.unwrap_err().to_string();
        assert!(err.contains("READ ONLY") || err.contains("1792"), "{err}");
        let rows = s.select_read_only(Some(&db), "SELECT id FROM rowline_ro_test", 10).await.unwrap();
        assert_eq!(rows.rows.len(), 1);
        s.execute(Some(&db), "DROP TABLE rowline_ro_test", 10).await.unwrap();
    }

    #[tokio::test]
    async fn full_round_trip() {
        let Some((s, db)) = session().await else {
            eprintln!("ROWLINE_TEST_MYSQL not set, skipping");
            return;
        };
        let t = "rowline_t_people";
        s.execute(Some(&db), &format!(
            "DROP TABLE IF EXISTS {t};
             CREATE TABLE {t} (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50) NOT NULL, big BIGINT UNSIGNED, price DECIMAL(10,2),
               born DATE, data JSON, pic BLOB, note TEXT, KEY idx_name (name));
             INSERT INTO {t} (name, big, price, born, data, pic, note) VALUES
               ('Ann', 18446744073709551615, 12.50, '2001-02-03', '{{\"a\":1}}', x'CAFE', 'hi;there'),
               ('Bob', 5, NULL, NULL, NULL, NULL, NULL);"
        ), 100).await.unwrap();

        let info = s.server_info().await.unwrap();
        assert!(info.version.starts_with("MySQL "));
        assert!(s.databases().await.unwrap().contains(&db));
        assert!(s.objects(None).await.unwrap().iter().any(|o| o.name == t && o.kind == ObjectKind::Table));

        let cols = s.schema_columns(None).await.unwrap();
        let (_, people_cols) = cols.iter().find(|(name, _)| name == t).expect("table in schema");
        assert_eq!(people_cols[..2], ["id".to_string(), "name".to_string()]);

        let st = s.structure(None, t).await.unwrap();
        assert_eq!(st.columns[0].name, "id");
        assert!(st.columns[0].primary_key && st.columns[0].auto_increment);
        assert_eq!(st.columns[2].data_type, "bigint unsigned");
        assert!(st.indexes.iter().any(|i| i.primary));
        assert!(st.indexes.iter().any(|i| i.name == "idx_name" && !i.unique));
        assert!(st.ddl.unwrap().contains("CREATE TABLE"));

        let req = PageRequest { database: None, schema: None, table: t.into(), filter: None, sort: vec![SortSpec { column: "id".into(), descending: false }], limit: 1, offset: 0 };
        let page = s.select_page(req.clone()).await.unwrap();
        assert!(page.truncated);
        let r = &page.rows[0];
        assert_eq!(r[0], json!(1));
        assert_eq!(r[1], json!("Ann"));
        assert_eq!(r[2], json!("18446744073709551615"), "big unsigned stays exact as string");
        assert_eq!(r[3], json!("12.50"), "decimal stays exact as string");
        assert_eq!(r[4], json!("2001-02-03"));
        assert_eq!(r[6], json!("0xCAFE"));
        assert_eq!(page.columns[6].type_name, "blob");
        assert_eq!(page.columns[7].type_name, "text");
        assert_eq!(s.count(PageRequest { filter: Some("price IS NULL".into()), ..req }).await.unwrap(), 1);

        let changes: ChangeSet = serde_json::from_value(json!({
            "updates": [{ "key": {"id": 2}, "values": {"name": "Bobby", "price": "3.14"} }],
            "inserts": [{ "name": "Cid" }],
            "deletes": [{ "id": 1 }]
        })).unwrap();
        assert_eq!(s.apply_changes(None, t, changes).await.unwrap(), 3);
        let r = s.execute(Some(&db), &format!("select id, name, price from {t} order by id"), 10).await.unwrap();
        assert_eq!(r[0].rows, vec![vec![json!(2), json!("Bobby"), json!("3.14")], vec![json!(3), json!("Cid"), json!(null)]]);

        // failing change set rolls back
        let bad: ChangeSet = serde_json::from_value(json!({
            "updates": [{ "key": {"id": 2}, "values": {"name": "Changed"} }],
            "inserts": [{ "name": null }]
        })).unwrap();
        assert!(s.apply_changes(None, t, bad).await.is_err());
        let r = s.execute(Some(&db), &format!("select name from {t} where id = 2"), 10).await.unwrap();
        assert_eq!(r[0].rows[0][0], json!("Bobby"));

        s.execute(Some(&db), &format!("DROP TABLE {t}"), 1).await.unwrap();
        s.close().await;
    }

    /// The app only has a cut `0x…` preview of binary values: written back it would replace the content
    #[tokio::test]
    async fn binary_values_are_not_replaced_by_their_preview() {
        let Some((s, db)) = session().await else { return };
        let t = "rowline_t_binary";
        s.execute(Some(&db), &format!(
            "DROP TABLE IF EXISTS {t};
             CREATE TABLE {t} (id INT PRIMARY KEY, pic LONGBLOB, raw VARBINARY(200), uid BINARY(4), place POINT, flag BIT(1), note TEXT);
             INSERT INTO {t} VALUES (1, x'CAFE', x'00FF', x'01020304', POINT(1, 2), b'0', 'a')"
        ), 1).await.unwrap();
        let set = |changes: serde_json::Value| -> ChangeSet { serde_json::from_value(changes).unwrap() };
        for col in ["pic", "raw", "uid", "place", "flag"] {
            for database in [None, Some(db.as_str())] {
                let changes = set(json!({ "updates": [{ "key": {"id": 1}, "values": {"note": "changed", col: "0x01"} }] }));
                let err = s.apply_changes(database, t, changes).await.expect_err(col).to_string();
                assert!(err.contains(col) && err.contains("binary"), "{err}");
            }
        }
        let read = format!("SELECT HEX(pic), HEX(raw), HEX(uid), ST_AsText(place), flag + 0, note FROM {t}");
        let r = s.execute(Some(&db), &read, 1).await.unwrap();
        assert_eq!(r[0].rows[0], vec![json!("CAFE"), json!("00FF"), json!("01020304"), json!("POINT(1 2)"), json!(0), json!("a")]);
        // NULL, text columns and the BIT(1) checkbox still work
        let changes = set(json!({ "updates": [{ "key": {"id": 1}, "values": {"pic": null, "flag": true, "note": "0xCAFE"} }] }));
        assert_eq!(s.apply_changes(None, t, changes).await.unwrap(), 1);
        let r = s.execute(Some(&db), &format!("SELECT pic, flag + 0, note FROM {t}"), 1).await.unwrap();
        assert_eq!(r[0].rows[0], vec![json!(null), json!(1), json!("0xCAFE")]);
        // a row can't be found by the preview of a binary key: an error, not "0 rows"
        s.execute(Some(&db), &format!("ALTER TABLE {t} DROP PRIMARY KEY, ADD PRIMARY KEY (uid)"), 1).await.unwrap();
        for changes in [json!({ "deletes": [{ "uid": "0x01020304" }] }), json!({ "updates": [{ "key": {"uid": "0x01020304"}, "values": {"note": "x"} }] })] {
            let err = s.apply_changes(None, t, set(changes)).await.unwrap_err().to_string();
            assert!(err.contains("uid") && err.contains("binary"), "{err}");
        }
        s.execute(Some(&db), &format!("DROP TABLE {t}"), 1).await.unwrap();
    }

    #[tokio::test]
    async fn cancel_stops_a_running_query() {
        let Some((s, db)) = session().await else { return };
        let s = std::sync::Arc::new(s);
        let s2 = s.clone();
        let db2 = db.clone();
        let handle = tokio::spawn(async move { s2.execute(Some(&db2), "SELECT SLEEP(20)", 10).await });
        tokio::time::sleep(Duration::from_millis(500)).await;
        let start = Instant::now();
        s.cancel(None).await.unwrap();
        let res = handle.await.unwrap();
        assert!(start.elapsed() < Duration::from_secs(5), "cancel took too long");
        // SLEEP returns 1 when interrupted, or the query errors — either way it ended early
        if let Ok(r) = res {
            assert_eq!(r[0].rows[0][0], json!(1));
        }
    }

    #[tokio::test]
    async fn cancel_with_an_owner_stops_only_that_tab() {
        let Some((s, db)) = session().await else { return };
        let s = std::sync::Arc::new(s);
        let run = |owner: &'static str, secs: u32| {
            let (s, db) = (s.clone(), db.clone());
            tokio::spawn(crate::owner::scope(Some(owner.into()), async move { s.execute(Some(&db), &format!("SELECT SLEEP({secs}) AS z"), 1).await }))
        };
        let a = run("tab-a", 20);
        let b = run("tab-b", 2);
        tokio::time::sleep(Duration::from_millis(500)).await;
        let start = Instant::now();
        s.cancel(Some("tab-a")).await.unwrap();
        let ra = a.await.unwrap();
        assert!(start.elapsed() < Duration::from_secs(3), "tab-a was not stopped");
        if let Ok(r) = ra {
            assert_eq!(r[0].rows[0][0], json!(1), "SLEEP returns 1 when killed");
        }
        // tab-b ran to the end: SLEEP returns 0 when not interrupted
        assert_eq!(b.await.unwrap().unwrap()[0].rows[0][0], json!(0));
        assert!(s.running.lock().unwrap().is_empty(), "nothing left in the running list");
    }

    #[tokio::test]
    async fn stops_reading_at_the_row_limit() {
        let Some((s, db)) = session().await else { return };
        let t = "rowline_test_many_rows";
        s.execute(Some(&db), &format!("DROP TABLE IF EXISTS {t}; CREATE TABLE {t} (id INT PRIMARY KEY); INSERT INTO {t} WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000) SELECT i FROM n"), 1).await.unwrap();
        // a table scan of big rows streams (small rows sit in the 16 KB net buffer); all 1,000 at 10 ms would take 10 s
        let slow = format!("SELECT id, REPEAT('x', 4000) AS pad, SLEEP(0.01) AS z FROM {t}");
        let start = Instant::now();
        let r = s.execute(Some(&db), &format!("{slow}; SELECT 2 AS after"), 5).await.unwrap();
        assert!(start.elapsed() < Duration::from_secs(4), "read past the limit: {:?}", start.elapsed());
        assert_eq!(r[0].rows.len(), 5);
        assert!(r[0].truncated);
        assert_eq!(r[1].rows[0][0], json!(2), "the next statement on the same connection still works");
        // and the pooled connection is fine afterwards
        assert_eq!(s.execute(Some(&db), "SELECT 3", 1).await.unwrap()[0].rows[0][0], json!(3));
        s.execute(Some(&db), &format!("DROP TABLE {t}"), 1).await.unwrap();
    }

    #[tokio::test]
    async fn cancel_stops_a_slow_count_too() {
        let Some((s, db)) = session().await else { return };
        let t = "rowline_test_slow_count";
        s.execute(Some(&db), &format!("DROP TABLE IF EXISTS {t}; CREATE TABLE {t} (id INT PRIMARY KEY); INSERT INTO {t} VALUES (1)"), 1).await.unwrap();
        // without a filter the count is quick and exact
        let req = |filter: Option<&str>| PageRequest { database: Some(db.clone()), schema: None, table: t.into(), filter: filter.map(str::to_string), sort: vec![], limit: 1, offset: 0 };
        assert_eq!(s.count(req(None)).await.unwrap(), 1);

        let s = std::sync::Arc::new(s);
        let s2 = s.clone();
        let slow = req(Some("SLEEP(20) = 0"));
        let handle = tokio::spawn(async move { s2.count(slow).await });
        tokio::time::sleep(Duration::from_millis(500)).await;
        let start = Instant::now();
        s.cancel(None).await.unwrap();
        let _ = handle.await.unwrap();
        assert!(start.elapsed() < Duration::from_secs(5), "cancel did not stop the count");
        s.execute(Some(&db), &format!("DROP TABLE {t}"), 1).await.unwrap();
    }
}
