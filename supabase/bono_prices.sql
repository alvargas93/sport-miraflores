-- Ejecutar en Supabase Dashboard → SQL Editor (proyecto Sport Miraflores)
-- Precios de bonos en la base de datos + precio congelado en cada bono mensual.
--
-- · bonos.price: precio actual de cada tipo de bono (se cambia aquí, en la BD).
-- · user_bonos.price: precio del bono de ese socio en ese mes. Lo rellena un
--   trigger al asignar o cambiar el bono, así que cambiar bonos.price NO altera
--   los meses ya asignados.
-- · Quitar el bono de un mes = user_bonos.bono_id = NULL (la fila se conserva
--   para que el bono recurrente no la vuelva a crear). price queda en NULL y ese
--   mes deja de facturarse. book_class ya lo trata como "sin bono".
-- Idempotente: se puede ejecutar varias veces.

-- ── 1. Precio en el catálogo ──────────────────────────────────────────────────
ALTER TABLE bonos ADD COLUMN IF NOT EXISTS price numeric(8,2)
  CHECK (price IS NULL OR price >= 0);

UPDATE bonos SET price = CASE
  WHEN max_classes = 5  THEN 35
  WHEN max_classes = 10 THEN 40
  WHEN max_classes = 15 THEN 45
  WHEN max_classes IS NULL THEN 50
END
WHERE price IS NULL;

-- ── 2. Precio congelado en cada bono mensual ─────────────────────────────────
ALTER TABLE user_bonos ADD COLUMN IF NOT EXISTS price numeric(8,2);

-- Rellenar los bonos ya asignados con el precio actual
UPDATE user_bonos ub
SET price = b.price
FROM bonos b
WHERE ub.bono_id = b.id AND ub.price IS NULL;

-- ── 3. Trigger: copia el precio al asignar / cambiar / quitar el bono ────────
CREATE OR REPLACE FUNCTION set_user_bono_price()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.bono_id IS DISTINCT FROM OLD.bono_id THEN
    NEW.price := (SELECT price FROM bonos WHERE id = NEW.bono_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_user_bonos_price ON user_bonos;
CREATE TRIGGER trg_user_bonos_price
  BEFORE INSERT OR UPDATE OF bono_id ON user_bonos
  FOR EACH ROW EXECUTE FUNCTION set_user_bono_price();

-- ── 4. Fecha de baja del usuario (para no facturar bonos desde ese mes) ──────
-- users.deactivated_at: momento en que el usuario pasó a inactivo.
-- Se rellena sola al desactivar y se borra al reactivar.
ALTER TABLE users ADD COLUMN IF NOT EXISTS deactivated_at timestamptz;

CREATE OR REPLACE FUNCTION set_user_deactivated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.is_active = false AND OLD.is_active IS DISTINCT FROM false THEN
    NEW.deactivated_at := now();
  ELSIF NEW.is_active = true THEN
    NEW.deactivated_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_deactivated_at ON users;
CREATE TRIGGER trg_users_deactivated_at
  BEFORE UPDATE OF is_active ON users
  FOR EACH ROW EXECUTE FUNCTION set_user_deactivated_at();

-- Usuarios ya inactivos: usar la última desactivación registrada en audit_log.
-- Si no hay registro (desactivados antes de existir el log), se toma la fecha
-- de hoy: sus meses pasados se siguen facturando y deja de contar desde este mes.
UPDATE users u
SET deactivated_at = COALESCE(
  (SELECT max(a.created_at) FROM audit_log a
   WHERE a.target_id = u.id AND a.action = 'user_deactivated'),
  now()
)
WHERE u.is_active = false AND u.deactivated_at IS NULL;
