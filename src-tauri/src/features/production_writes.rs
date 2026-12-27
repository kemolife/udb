// Compiled by `fel feature build` from production_writes.feature.fel. Edit the feature, not this file.

//! When a tab may change data, and when uDB asks first.

pub use super::app::{Engine, Environment};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tab {
    Locked,
    Unlocked,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Script {
    ReadsOnly,
    ChangesData,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Rows {
    Some,
    Every,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Protection {
    None,
    WriteLock,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Writes {
    Allowed,
    Refused,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Question {
    None,
    Production,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EveryRowQuestion {
    None,
    Asked,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ProtectionInput {
    pub engine: Engine,
    pub environment: Environment,
}

impl ProtectionInput {
    pub fn protection(&self) -> Protection {
        // several rules may apply, and the first one decides
        #[allow(unreachable_patterns)]
        match (self.engine, self.environment) {
            // postgres_production: PostgreSQL itself can keep a production tab read-only.
            (Engine::Postgres, Environment::Prod) => Protection::WriteLock,
            // other_engines: Only PostgreSQL has the lock.
            (Engine::Mysql | Engine::Sqlite, _) => Protection::None,
            // outside_production: Data outside production may change freely.
            (_, Environment::Local | Environment::Dev | Environment::Staging) => Protection::None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WritesInput {
    pub engine: Engine,
    pub environment: Environment,
    pub tab: Tab,
}

impl WritesInput {
    pub fn writes(&self) -> Writes {
        let protection = ProtectionInput { engine: self.engine, environment: self.environment }.protection();
        match (self.tab, protection) {
            // tab_locked: A production tab is read-only until the user unlocks it.
            (Tab::Locked, Protection::WriteLock) => Writes::Refused,
            // tab_unlocked: The user unlocked writes in this tab. Other tabs stay read-only.
            (Tab::Unlocked, Protection::WriteLock) => Writes::Allowed,
            // no_lock: There is no lock on this connection.
            (_, Protection::None) => Writes::Allowed,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct QuestionInput {
    pub engine: Engine,
    pub environment: Environment,
    pub tab: Tab,
    pub script: Script,
}

impl QuestionInput {
    pub fn question(&self) -> Question {
        let writes = WritesInput { engine: self.engine, environment: self.environment, tab: self.tab }.writes();
        // several rules may apply, and the first one decides
        #[allow(unreachable_patterns)]
        match (self.environment, self.script, writes) {
            // nothing_can_change: The server refuses the change, so there is nothing to confirm.
            (_, _, Writes::Refused) => Question::None,
            // only_reads: Reading does not change production.
            (_, Script::ReadsOnly, _) => Question::None,
            // not_production: Only production asks before a change.
            (Environment::Local | Environment::Dev | Environment::Staging, _, _) => Question::None,
            // change_on_production: On production the user confirms every run that changes data or schema.
            (Environment::Prod, Script::ChangesData, Writes::Allowed) => Question::Production,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EveryRowQuestionInput {
    pub engine: Engine,
    pub environment: Environment,
    pub tab: Tab,
    pub rows: Rows,
}

impl EveryRowQuestionInput {
    pub fn every_row_question(&self) -> EveryRowQuestion {
        let writes = WritesInput { engine: self.engine, environment: self.environment, tab: self.tab }.writes();
        // several rules may apply, and the first one decides
        #[allow(unreachable_patterns)]
        match (self.rows, writes) {
            // cannot_change_rows: The server refuses the change, so there is nothing to confirm.
            (_, Writes::Refused) => EveryRowQuestion::None,
            // some_rows: The SQL says which rows it changes.
            (Rows::Some, _) => EveryRowQuestion::None,
            // all_rows: A missing WHERE is often a mistake, on every connection.
            (Rows::Every, Writes::Allowed) => EveryRowQuestion::Asked,
        }
    }
}
