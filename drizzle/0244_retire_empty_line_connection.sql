-- Remove apenas a estrutura ociosa. Se houver credenciais ou pedidos,
-- a instalação conserva os registros para tratamento pelo administrador.
DO $$
BEGIN
  IF to_regclass('salvy_connection') IS NOT NULL THEN
    LOCK TABLE "salvy_connection" IN ACCESS EXCLUSIVE MODE;
    IF NOT EXISTS (SELECT 1 FROM "salvy_connection") THEN
      DROP TABLE "salvy_connection";
    END IF;
  END IF;
END
$$;
