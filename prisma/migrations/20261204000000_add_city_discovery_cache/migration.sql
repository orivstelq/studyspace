CREATE TABLE "CityDiscoveryCache" (
    "slot" SMALLINT PRIMARY KEY CHECK ("slot" >= 0 AND "slot" < 2048),
    "key" VARCHAR(64) NOT NULL,
    "payload" JSONB NOT NULL,
    "freshUntil" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL
);

REVOKE ALL ON TABLE "CityDiscoveryCache" FROM PUBLIC, studyspace_app, studyspace_saved, studyspace_maintenance;
GRANT SELECT, INSERT, UPDATE ON TABLE "CityDiscoveryCache" TO studyspace_saved;
