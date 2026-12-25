// Compiled by `fel feature build` from ai_access.feature.fel. Edit the feature, not this file.

//! What Claude and the `udb` command may do with a connection.

pub use super::app::{Environment};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Caller {
    Chat,
    Udb,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Setting {
    NotSet,
    Data,
    Schema,
    Off,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Statement {
    OneRead,
    Other,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Access {
    Data,
    Schema,
    Off,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Connection {
    Visible,
    Hidden,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Rows {
    Run,
    AskFirst,
    RefuseAccess,
    RefuseStatement,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AccessInput {
    pub environment: Environment,
    pub setting: Setting,
}

impl AccessInput {
    pub fn access(&self) -> Access {
        // chosen_data: The user chose schema and data for this connection.
        if self.setting == Setting::Data {
            return Access::Data;
        }
        // chosen_schema: The user chose schema only for this connection.
        if self.setting == Setting::Schema {
            return Access::Schema;
        }
        // chosen_off: The user closed this connection for Claude.
        if self.setting == Setting::Off {
            return Access::Off;
        }
        // production_default: Production rows stay closed until the user opens them.
        if self.setting == Setting::NotSet && self.environment == Environment::Prod {
            return Access::Schema;
        }
        // other_default: Outside production Claude can read rows without any setup.
        Access::Data
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ConnectionInput {
    pub environment: Environment,
    pub setting: Setting,
}

impl ConnectionInput {
    pub fn connection(&self) -> Connection {
        let access = AccessInput { environment: self.environment, setting: self.setting }.access();
        // closed: Claude does not learn that a closed connection exists.
        if access == Access::Off {
            return Connection::Hidden;
        }
        // open: Tables and columns can be read with schema only as well.
        Connection::Visible
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RowsInput {
    pub caller: Caller,
    pub environment: Environment,
    pub setting: Setting,
    pub statement: Statement,
}

impl RowsInput {
    pub fn rows(&self) -> Rows {
        let access = AccessInput { environment: self.environment, setting: self.setting }.access();
        // rows_closed: Reading rows needs access to data.
        if access != Access::Data {
            return Rows::RefuseAccess;
        }
        // not_a_read: Claude and `udb` can only read. A write is refused before the user is asked.
        if access == Access::Data && self.statement == Statement::Other {
            return Rows::RefuseStatement;
        }
        // chat_on_production: On production the user approves every query of the Claude panel.
        if access == Access::Data && self.statement == Statement::OneRead && self.caller == Caller::Chat && self.environment == Environment::Prod {
            return Rows::AskFirst;
        }
        // udb_on_production: An agent in a terminal checks data on its own. The user allowed it by opening the rows.
        if access == Access::Data && self.statement == Statement::OneRead && self.caller == Caller::Udb && self.environment == Environment::Prod {
            return Rows::Run;
        }
        // outside_production: One read outside production needs no approval.
        Rows::Run
    }
}
