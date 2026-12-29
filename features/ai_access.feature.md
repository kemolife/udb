# Claude and `udb` on a connection

Two kinds of callers read databases through uDB. The Claude panel works next to a person who can answer a question.
The `udb` command is for agents in a terminal, where nobody can. Both see only what the user opened in the connection
settings, and these rules say what that means for each query.

## What the decision depends on

`environment` is a shared list, so a new kind of environment needs an answer here before the rules pass the check.

```fel
feature ai_access
  "What Claude and the `udb` command may do with a connection."

use app

given caller: chat | udb
  "Who asks: the Claude panel in the app, or an agent in a terminal."
given environment: Environment
given setting: not_set | data | schema | off
  "Claude access in the connection settings."
given statement: one_read | other
  "`one_read` is a single statement that only reads."
```

## How much is open

`not_set` is a connection whose user never chose anything, so the last two rules are the defaults.

```fel
decide access: data | schema | off
  "How much of a connection Claude and `udb` may see."

rule chosen_data
  when setting is data
  then data
  because "The user chose schema and data for this connection."

rule chosen_schema
  when setting is schema
  then schema
  because "The user chose schema only for this connection."

rule chosen_off
  when setting is off
  then off
  because "The user closed this connection for Claude."

rule production_default
  when setting is not_set and environment is prod
  then schema
  because "Production rows stay closed until the user opens them."

rule other_default
  // no `is not prod` here: a new environment stays closed until a rule names it
  when setting is not_set and environment is local or dev or staging
  then data
  because "Outside production Claude can read rows without any setup."
```

## Whether the connection is visible

A closed connection is missing from the list that Claude gets. An error message would tell Claude that it exists.

```fel
decide connection: visible | hidden
  "Whether Claude and `udb` know that the connection exists."

rule closed
  when access is off
  then hidden
  because "Claude does not learn that a closed connection exists."

rule open
  when access is not off
  then visible
  because "Tables and columns can be read with schema only as well."
```

## What happens with a query

The two callers differ only on production. We talked about asking for `udb` too and decided against it: the agent
checks data on its own, and the user has already opened the rows of that connection.

```fel
decide rows: run | ask_first | refuse_access | refuse_statement
  "What happens with a query of Claude or `udb`."

rule rows_closed
  when access is not data
  then refuse_access
  because "Reading rows needs access to data."

rule not_a_read
  when access is data and statement is other
  then refuse_statement
  because "Claude and `udb` can only read. A write is refused before the user is asked."

rule chat_on_production
  when access is data and statement is one_read and caller is chat and environment is prod
  then ask_first
  because "On production the user approves every query of the Claude panel."

rule udb_on_production
  when access is data and statement is one_read and caller is udb and environment is prod
  then run
  because "An agent in a terminal checks data on its own. The user allowed it by opening the rows."

rule outside_production
  when access is data and statement is one_read and environment is local or dev or staging
  then run
  because "One read outside production needs no approval."
```

## Examples

```fel
case "a new production connection shows no rows"
  when environment is prod, setting is not_set
  then refuse_access

case "a write on production is refused without a question"
  when environment is prod, setting is data, statement is other
  then refuse_statement

case "Claude asks before it reads production"
  when caller is chat, environment is prod, setting is data, statement is one_read
  then ask_first

case "an agent in a terminal reads production without a question"
  when caller is udb, environment is prod, setting is data, statement is one_read
  then run
```

## What must never happen

```fel
never "rows leave a connection that is not open for data"
  when access is not data and rows is run or ask_first

never "rows are read although the user chose schema only or off"
  when setting is schema or off and rows is run or ask_first

never "Claude sees a connection that the user closed"
  when setting is off and connection is visible

never "Claude or `udb` changes data"
  when statement is other and rows is run or ask_first

never "the Claude panel reads production without a question"
  when caller is chat and environment is prod and rows is run

never "production rows are open before the user chooses so"
  when environment is prod and setting is not_set and rows is run or ask_first

never "a connection that Claude cannot see answers a query"
  when connection is hidden and rows is run or ask_first

never "`udb` waits for an approval, because a terminal has no place to ask"
  when caller is udb and rows is ask_first
```
