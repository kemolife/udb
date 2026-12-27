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
        // postgres_production: PostgreSQL itself can keep a production tab read-only.
        if self.engine == Engine::Postgres && self.environment == Environment::Prod {
            return Protection::WriteLock;
        }
        // other_engines: Only PostgreSQL has the lock.
        if self.engine != Engine::Postgres {
            return Protection::None;
        }
        // outside_production: Data outside production may change freely.
        Protection::None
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
        // tab_locked: A production tab is read-only until the user unlocks it.
        if protection == Protection::WriteLock && self.tab == Tab::Locked {
            return Writes::Refused;
        }
        // tab_unlocked: The user unlocked writes in this tab. Other tabs stay read-only.
        if protection == Protection::WriteLock && self.tab == Tab::Unlocked {
            return Writes::Allowed;
        }
        // no_lock: There is no lock on this connection.
        Writes::Allowed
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
        // nothing_can_change: The server refuses the change, so there is nothing to confirm.
        if writes == Writes::Refused {
            return Question::None;
        }
        // only_reads: Reading does not change production.
        if self.script == Script::ReadsOnly {
            return Question::None;
        }
        // not_production: Only production asks before a change.
        if self.environment == Environment::Local || self.environment == Environment::Dev || self.environment == Environment::Staging {
            return Question::None;
        }
        // change_on_production: On production the user confirms every run that changes data or schema.
        Question::Production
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
        // cannot_change_rows: The server refuses the change, so there is nothing to confirm.
        if writes == Writes::Refused {
            return EveryRowQuestion::None;
        }
        // some_rows: The SQL says which rows it changes.
        if self.rows == Rows::Some {
            return EveryRowQuestion::None;
        }
        // all_rows: A missing WHERE is often a mistake, on every connection.
        EveryRowQuestion::Asked
    }
}
