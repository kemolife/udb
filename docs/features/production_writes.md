<!-- Compiled by `fel feature build` from production_writes.feature.fel. Edit that file, not this page. -->

# Production writes

When a tab may change data, and when uDB asks first.

## What is known

| Input | Values | Meaning |
|---|---|---|
| engine | mysql, postgres, sqlite |  |
| environment | local, dev, staging, prod | Set for each connection. |
| tab | locked, unlocked | `unlocked` after the user clicks Unlock writes in this tab, for the database it shows now. |
| script | reads_only, changes_data | The SQL of a run. Edits in the grid always go through the review dialog. |
| rows | some, every | `every`: the SQL has an UPDATE or DELETE without WHERE. |

## What never happens

| Never | When |
|---|---|
| a locked production tab changes PostgreSQL data | engine is postgres and environment is prod and tab is locked and writes is allowed |
| production changes without a question | environment is prod and script is changes_data and writes is allowed and question is none |
| uDB asks about a change that the server refuses | writes is refused and (question is production or every_row_question is asked) |
| every row changes without a question | rows is every and writes is allowed and every_row_question is none |

## Protection

Whether tabs of this connection start read-only.

Possible results: none, write_lock.

| Rule | When | Result | Why |
|---|---|---|---|
| Postgres production | engine is postgres and environment is prod | write_lock | PostgreSQL itself can keep a production tab read-only. |
| Other engines | engine is not postgres | none | Only PostgreSQL has the lock. |
| Outside production | environment is local or dev or staging | none | Data outside production may change freely. |

## Writes

Whether this tab may change data now.

Possible results: allowed, refused.

| Rule | When | Result | Why |
|---|---|---|---|
| Tab locked | protection is write_lock and tab is locked | refused | A production tab is read-only until the user unlocks it. |
| Tab unlocked | protection is write_lock and tab is unlocked | allowed | The user unlocked writes in this tab. Other tabs stay read-only. |
| No lock | protection is none | allowed | There is no lock on this connection. |

## Question

Whether uDB asks before it runs the SQL.

Possible results: none, production.

| Rule | When | Result | Why |
|---|---|---|---|
| Nothing can change | writes is refused | none | The server refuses the change, so there is nothing to confirm. |
| Only reads | script is reads_only | none | Reading does not change production. |
| Not production | environment is local or dev or staging | none | Only production asks before a change. |
| Change on production | environment is prod and writes is allowed and script is changes_data | production | On production the user confirms every run that changes data or schema. |

Confirmed cases:

| Case | When | Result |
|---|---|---|
| a change on production MySQL asks first | engine is mysql, environment is prod, script is changes_data | production |
| an unlocked PostgreSQL tab still asks | engine is postgres, environment is prod, tab is unlocked, script is changes_data | production |
| a locked PostgreSQL tab does not ask | engine is postgres, environment is prod, tab is locked | none |

## Every row question

Whether uDB asks before it changes every row of a table. On production this comes before the other question.

Possible results: none, asked.

| Rule | When | Result | Why |
|---|---|---|---|
| Cannot change rows | writes is refused | none | The server refuses the change, so there is nothing to confirm. |
| Some rows | rows is some | none | The SQL says which rows it changes. |
| All rows | rows is every and writes is allowed | asked | A missing WHERE is often a mistake, on every connection. |

Confirmed cases:

| Case | When | Result |
|---|---|---|
| UPDATE without WHERE on a local database | environment is local, rows is every | asked |
| UPDATE without WHERE in a locked production tab | engine is postgres, environment is prod, tab is locked, rows is every | none |
