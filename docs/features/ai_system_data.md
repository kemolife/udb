<!-- Compiled by `fel feature build` from ai_system_data.feature.fel. Edit that file, not this page. -->

# Ai system data

Which parts of a database server Claude and `udb` may not read, whatever the access setting is.

## What is known

| Input | Values | Meaning |
|---|---|---|
| engine | mysql, postgres, sqlite |  |
| place | ordinary, catalog, system | Where the tables are. `catalog` is information_schema, which describes the tables. `system` is what the server keeps for itself: the databases mysql, performance_schema and sys in MySQL, and every pg_ schema in PostgreSQL. |
| login | ordinary, superuser, server_files | The database user. `server_files` has a PostgreSQL role that reads or writes files on the server or starts programs there. uDB checks this only in PostgreSQL. |

## What never happens

| Never | When |
|---|---|
| AI reads the system data of a server | engine is mysql or postgres and place is system and reading is allowed |
| AI works as a PostgreSQL superuser | engine is postgres and login is not ordinary and reading is allowed |

## Reading

Whether tables may be listed, described and read.

Possible results: allowed, place_refused, superuser_refused, server_files_refused.

| Rule | When | Result | Why |
|---|---|---|---|
| System place | place is system and engine is mysql or postgres | place_refused | The server keeps password hashes and the queries of other users there. |
| Postgres catalog | place is catalog and engine is postgres | place_refused | It can show the options of foreign servers, which may contain passwords. `describe` gives the structure without it. |
| Postgres superuser | engine is postgres and place is ordinary and login is superuser | superuser_refused | A superuser can leave a read-only transaction and reach the files of the server. |
| Postgres server files | engine is postgres and place is ordinary and login is server_files | server_files_refused | Even a SELECT could read files or start programs on the server. |
| Postgres ordinary | engine is postgres and place is ordinary and login is ordinary | allowed | The access setting of the connection decides the rest. |
| Mysql open | engine is mysql and place is ordinary or catalog | allowed | In MySQL information_schema shows only what the user may see anyway. |
| Sqlite | engine is sqlite | allowed | SQLite is one file without users or system databases. |

Confirmed cases:

| Case | When | Result |
|---|---|---|
| udb tables --db mysql | engine is mysql, place is system | place_refused |
| a query in pg_catalog | engine is postgres, place is system | place_refused |
| information_schema in PostgreSQL | engine is postgres, place is catalog | place_refused |
| information_schema in MySQL | engine is mysql, place is catalog | allowed |
| a PostgreSQL superuser | engine is postgres, place is ordinary, login is superuser | superuser_refused |
| a PostgreSQL user who can read server files | engine is postgres, place is ordinary, login is server_files | server_files_refused |
| an ordinary PostgreSQL user | engine is postgres, place is ordinary, login is ordinary | allowed |
| a SQLite file | engine is sqlite | allowed |
