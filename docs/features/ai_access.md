<!-- Compiled by `fel feature build` from ai_access.feature.fel. Edit that file, not this page. -->

# Ai access

What Claude and the `udb` command may do with a connection.

## What is known

| Input | Values | Meaning |
|---|---|---|
| caller | chat, udb | Who asks: the Claude panel in the app, or an agent in a terminal. |
| environment | local, dev, staging, prod | Set for each connection. |
| setting | not_set, data, schema, off | Claude access in the connection settings. |
| statement | one_read, other | `one_read` is a single statement that only reads. |

## What never happens

| Never | When |
|---|---|
| rows leave a connection that is not open for data | access is not data and rows is run or ask_first |
| rows are read although the user chose schema only or off | setting is schema or off and rows is run or ask_first |
| Claude sees a connection that the user closed | setting is off and connection is visible |
| Claude or `udb` changes data | statement is other and rows is run or ask_first |
| the Claude panel reads production without a question | caller is chat and environment is prod and rows is run |
| production rows are open before the user chooses so | environment is prod and setting is not_set and rows is run or ask_first |
| a connection that Claude cannot see answers a query | connection is hidden and rows is run or ask_first |
| `udb` waits for an approval, because a terminal has no place to ask | caller is udb and rows is ask_first |

## Access

How much of a connection Claude and `udb` may see.

Possible results: data, schema, off.

| Rule | When | Result | Why |
|---|---|---|---|
| Chosen data | setting is data | data | The user chose schema and data for this connection. |
| Chosen schema | setting is schema | schema | The user chose schema only for this connection. |
| Chosen off | setting is off | off | The user closed this connection for Claude. |
| Production default | setting is not_set and environment is prod | schema | Production rows stay closed until the user opens them. |
| Other default | setting is not_set and environment is local or dev or staging | data | Outside production Claude can read rows without any setup. |

## Connection

Whether Claude and `udb` know that the connection exists.

Possible results: visible, hidden.

| Rule | When | Result | Why |
|---|---|---|---|
| Closed | access is off | hidden | Claude does not learn that a closed connection exists. |
| Open | access is not off | visible | Tables and columns can be read with schema only as well. |

## Rows

What happens with a query of Claude or `udb`.

Possible results: run, ask_first, refuse_access, refuse_statement.

| Rule | When | Result | Why |
|---|---|---|---|
| Rows closed | access is not data | refuse_access | Reading rows needs access to data. |
| Not a read | access is data and statement is other | refuse_statement | Claude and `udb` can only read. A write is refused before the user is asked. |
| Chat on production | access is data and statement is one_read and caller is chat and environment is prod | ask_first | On production the user approves every query of the Claude panel. |
| Udb on production | access is data and statement is one_read and caller is udb and environment is prod | run | An agent in a terminal checks data on its own. The user allowed it by opening the rows. |
| Outside production | access is data and statement is one_read and environment is local or dev or staging | run | One read outside production needs no approval. |

Confirmed cases:

| Case | When | Result |
|---|---|---|
| a new production connection shows no rows | environment is prod, setting is not_set | refuse_access |
| a write on production is refused without a question | environment is prod, setting is data, statement is other | refuse_statement |
| Claude asks before it reads production | caller is chat, environment is prod, setting is data, statement is one_read | ask_first |
| an agent in a terminal reads production without a question | caller is udb, environment is prod, setting is data, statement is one_read | run |
