BEGIN;

LOCK TABLE "Account" IN SHARE ROW EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM "Account" antiga
        JOIN "Account" canonica ON canonica."accountId" = antiga."accountId"
            AND canonica.issuer = CASE antiga.issuer
                WHEN 'oauth:credential' THEN 'local:credential'
                WHEN 'oauth:google' THEN 'https://accounts.google.com'
            END
        WHERE antiga.issuer IN ('oauth:credential', 'oauth:google')
    ) THEN
        RAISE EXCEPTION 'Conflito em Account (issuer, accountId): revise as contas duplicadas antes do backfill.';
    END IF;
END $$;

UPDATE "Account"
SET issuer = CASE issuer
    WHEN 'oauth:credential' THEN 'local:credential'
    WHEN 'oauth:google' THEN 'https://accounts.google.com'
END
WHERE issuer IN ('oauth:credential', 'oauth:google');

COMMIT;
