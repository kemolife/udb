<!-- Compiled by `fel feature build` from filter_value.feature.fel. Edit that file, not this page. -->

# Filter value

How a table filter compares a column with the text that the user typed.

## What is known

| Input | Values | Meaning |
|---|---|---|
| engine | mysql, postgres, sqlite |  |
| column | number, boolean, bits, text, other | What the column holds. `bits` is the BIT type. `other` is everything else, such as dates, JSON, intervals, ranges and arrays. |
| value | number, words | Whether the typed text is a plain number such as 5 or -1.5. |

## What never happens

| Never | When |
|---|---|
| typed words go into the SQL without quotes | value is words and literal is plain |
| PostgreSQL compares something that is not a number with a number | engine is postgres and column is not number and literal is plain |

## Literal

How the value goes into the SQL: 5 or '5'.

Possible results: plain, quoted.

| Rule | When | Result | Why |
|---|---|---|---|
| Number in number column | column is number and value is number | plain | PostgreSQL refuses '1.5' for a whole-number column, but it can compare the column with 1.5. |
| Zero or one | column is boolean or bits and value is number and engine is mysql or sqlite | plain | MySQL and SQLite keep these values as numbers. |
| Postgres boolean or bits | column is boolean or bits and engine is postgres | quoted | PostgreSQL cannot compare them with a number, but it reads '1'. |
| Not a number column | column is text or other | quoted | The database turns the text into the type of the column. A number would be an error for a PostgreSQL interval, range or array. |
| Words | value is words | quoted | Only a number can go without quotes. |

Confirmed cases:

| Case | When | Result |
|---|---|---|
| an interval column in PostgreSQL | engine is postgres, column is other, value is number | quoted |
| a BIT column in PostgreSQL | engine is postgres, column is bits, value is number | quoted |
| a BIT column in MySQL | engine is mysql, column is bits, value is number | plain |
| a price | column is number, value is number | plain |

## Text search

Whether `contains` and other text searches turn the column into text first.

Possible results: direct, as_text.

| Rule | When | Result | Why |
|---|---|---|---|
| Postgres not text | engine is postgres and column is not text | as_text | LIKE in PostgreSQL works only with text. |
| Postgres text | engine is postgres and column is text | direct | The column is text already. |
| Other engines | engine is mysql or sqlite | direct | These databases turn the column into text themselves. |

Confirmed cases:

| Case | When | Result |
|---|---|---|
| part of a number in PostgreSQL | engine is postgres, column is number | as_text |
| part of a text in PostgreSQL | engine is postgres, column is text | direct |
| part of a number in MySQL | engine is mysql, column is number | direct |
