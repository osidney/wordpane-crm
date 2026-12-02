ALTER TABLE "zernio_inbox_account" ADD COLUMN "connected_at" timestamp NOT NULL DEFAULT now();
