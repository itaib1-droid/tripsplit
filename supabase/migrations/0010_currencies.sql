-- TripSplit - full currency registry.
-- Any currency here has a live ECB rate to every other (via Frankfurter), so a
-- trip can be tracked in, and settle to, whichever currency the two of you pick.
--
-- Deliberately ASCII-only: non-ASCII symbol characters are built with chr(),
-- because pasting non-ASCII into a web SQL editor can re-encode it. Safe to run
-- more than once (upsert). Keeps ILS and USD, adds the rest.

insert into public.currencies (code, symbol, name, decimals) values
  ('ILS', chr(8362), 'Israeli new shekel', 2),
  ('USD', '$', 'US dollar', 2),
  ('EUR', chr(8364), 'Euro', 2),
  ('GBP', chr(163), 'British pound', 2),
  ('IDR', 'Rp', 'Indonesian rupiah', 0),
  ('AUD', 'A$', 'Australian dollar', 2),
  ('BRL', 'R$', 'Brazilian real', 2),
  ('CAD', 'C$', 'Canadian dollar', 2),
  ('CHF', 'Fr', 'Swiss franc', 2),
  ('CNY', 'CN' || chr(165), 'Chinese yuan', 2),
  ('CZK', 'K' || chr(269), 'Czech koruna', 2),
  ('DKK', 'kr', 'Danish krone', 2),
  ('HKD', 'HK$', 'Hong Kong dollar', 2),
  ('HUF', 'Ft', 'Hungarian forint', 0),
  ('INR', chr(8377), 'Indian rupee', 2),
  ('ISK', 'kr', 'Icelandic krona', 0),
  ('JPY', chr(165), 'Japanese yen', 0),
  ('KRW', chr(8361), 'South Korean won', 0),
  ('MXN', 'Mex$', 'Mexican peso', 2),
  ('MYR', 'RM', 'Malaysian ringgit', 2),
  ('NOK', 'kr', 'Norwegian krone', 2),
  ('NZD', 'NZ$', 'New Zealand dollar', 2),
  ('PHP', chr(8369), 'Philippine peso', 2),
  ('PLN', 'z' || chr(322), 'Polish zloty', 2),
  ('RON', 'lei', 'Romanian leu', 2),
  ('SEK', 'kr', 'Swedish krona', 2),
  ('SGD', 'S$', 'Singapore dollar', 2),
  ('THB', chr(3647), 'Thai baht', 2),
  ('TRY', chr(8378), 'Turkish lira', 2),
  ('ZAR', 'R', 'South African rand', 2)
on conflict (code) do update
  set symbol = excluded.symbol,
      name = excluded.name,
      decimals = excluded.decimals;
