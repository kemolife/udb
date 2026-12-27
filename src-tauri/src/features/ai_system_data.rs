// Compiled by `fel feature build` from ai_system_data.feature.fel. Edit the feature, not this file.

//! Which parts of a database server Claude and `udb` may not read, whatever the access setting is.

pub use super::app::{Engine};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Place {
    Ordinary,
    Catalog,
    System,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Login {
    Ordinary,
    Superuser,
    ServerFiles,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reading {
    Allowed,
    PlaceRefused,
    SuperuserRefused,
    ServerFilesRefused,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ReadingInput {
    pub engine: Engine,
    pub place: Place,
    pub login: Login,
}

impl ReadingInput {
    pub fn reading(&self) -> Reading {
        // system_place: The server keeps password hashes and the queries of other users there.
        if self.place == Place::System && (self.engine == Engine::Mysql || self.engine == Engine::Postgres) {
            return Reading::PlaceRefused;
        }
        // postgres_catalog: It can show the options of foreign servers, which may contain passwords. `describe` gives the structure without it.
        if self.place == Place::Catalog && self.engine == Engine::Postgres {
            return Reading::PlaceRefused;
        }
        // postgres_superuser: A superuser can leave a read-only transaction and reach the files of the server.
        if self.engine == Engine::Postgres && self.place == Place::Ordinary && self.login == Login::Superuser {
            return Reading::SuperuserRefused;
        }
        // postgres_server_files: Even a SELECT could read files or start programs on the server.
        if self.engine == Engine::Postgres && self.place == Place::Ordinary && self.login == Login::ServerFiles {
            return Reading::ServerFilesRefused;
        }
        // postgres_ordinary: The access setting of the connection decides the rest.
        if self.engine == Engine::Postgres && self.place == Place::Ordinary && self.login == Login::Ordinary {
            return Reading::Allowed;
        }
        // mysql_open: In MySQL information_schema shows only what the user may see anyway.
        if self.engine == Engine::Mysql && (self.place == Place::Ordinary || self.place == Place::Catalog) {
            return Reading::Allowed;
        }
        // sqlite: SQLite is one file without users or system databases.
        Reading::Allowed
    }
}
