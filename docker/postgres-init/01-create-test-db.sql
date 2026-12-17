-- Runs once, when the postgres volume is first initialised.
-- Separate database for automated tests, so they never touch development data.
CREATE DATABASE wallet_test;
