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
        match (self.engine, self.place, self.login) {
            // system_place: The server keeps password hashes and the queries of other users there.
            (Engine::Mysql | Engine::Postgres, Place::System, _) => Reading::PlaceRefused,
            // postgres_catalog: It can show the options of foreign servers, which may contain passwords. `describe` gives the structure without it.
            (Engine::Postgres, Place::Catalog, _) => Reading::PlaceRefused,
            // postgres_superuser: A superuser can leave a read-only transaction and reach the files of the server.
            (Engine::Postgres, Place::Ordinary, Login::Superuser) => Reading::SuperuserRefused,
            // postgres_server_files: Even a SELECT could read files or start programs on the server.
            (Engine::Postgres, Place::Ordinary, Login::ServerFiles) => Reading::ServerFilesRefused,
            // postgres_ordinary: The access setting of the connection decides the rest.
            (Engine::Postgres, Place::Ordinary, Login::Ordinary) => Reading::Allowed,
            // mysql_open: In MySQL information_schema shows only what the user may see anyway.
            (Engine::Mysql, Place::Ordinary | Place::Catalog, _) => Reading::Allowed,
            // sqlite: SQLite is one file without users or system databases.
            (Engine::Sqlite, _, _) => Reading::Allowed,
        }
    }
}
