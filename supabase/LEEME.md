# Guía de archivos SQL (`supabase/`)

> **Regla de oro:** en una base de producción **ya existente**, nunca corras
> archivos completos de instalación ni re-ejecutes migraciones antiguas sin
> comprobar su estado. En particular, **NO re-ejecutes `00049_personal_datos_y_baja.sql`**
> (ya está aplicada en producción aunque no figura en el historial remoto de
> migraciones).

## Estructura general

- `supabase/migrations/` — Fuente de verdad histórica (migraciones `00001` en
  adelante, sin borrar ni renombrar para preservar trazabilidad).
  - Existen dos pares de prefijos duplicados históricos (`00099_*` y `00100_*`):
    **no se renombran**; las migraciones nuevas siguen desde `00115_`.
  - `00115_seguridad_y_tablas_base.sql` declara con `CREATE TABLE IF NOT EXISTS`
    las 5 tablas que originalmente se crearon fuera de migraciones
    (`app_settings`, `bank_accounts`, `cash_sessions`, `embudo_config`,
    `embudo_orders`) y endurece RLS, `GRANTS` y funciones trigger.
  - `00116_caja_nio_y_visibilidad_inactivos.sql` corrige `finance_cash_approve`
    (deposita sólo `NIO` en `caja_fuerte_nio` con método `efectivo_nio`),
    oculta cuentas/métodos inactivos o en `USD` de la app, y restringe la
    lectura de clases, planes y sesiones inactivas únicamente a `admin` y
    `superadmin` (`public.is_admin()`).
  - `00117_rls_restrictivo_cuentas_y_ocupacion.sql` refuerza `bank_accounts` y
    `payment_methods` con políticas `RESTRICTIVE` (para impedir que políticas
    permisivas previas expongan filas inactivas o `USD`) y filtra
    `session_occupancy` para omitir clases inactivas a no administradores.
  - `00118_rls_anon_sin_is_admin.sql` y `00119_session_occupancy_anon.sql`
    separan las políticas `SELECT` de `anon` y `authenticated` en `classes`,
    `plans` y `sessions`, y evalúan `admin`/`superadmin` con `aal2` directamente
    en `session_occupancy`, para que `anon` consulte sólo filas activas sin
    invocar ni recibir permiso sobre `public.is_admin()`.
- **Dos linajes de esquema financiero (compatibilidad):**
  - El repositorio base (`00010_finance.sql`) usa el modelo `repository`
    (`accounts`, `cash_registers`, `invoices`).
  - La instancia de producción actual usa el modelo `bank_accounts_split`
    (`bank_accounts`, `cash_sessions`, `app_settings`). La función
    `public.crm_finance_layout()` (migración `00022`) detecta cuál aplica y
    protege contra mezclas.

---

## Los 18 archivos SQL en la raíz de `supabase/`

Todos se conservan por compatibilidad con scripts, pruebas y documentación.

### 1. Plantilla para un gimnasio nuevo
| Archivo | Propósito | Generado automáticamente |
|---|---|---|
| `INSTALAR-BASE.sql` | Plantilla completa y neutra (sin datos ni referencias de producción) para clonar a un proyecto nuevo. | Sí (`node scripts/build-install-sql.mjs`, verificado en CI) |
| `PERSONALIZAR-GIMNASIO.sql` | Paso posterior a `INSTALAR-BASE.sql`: asigna el dueño como admin, crea la cuenta principal en **Córdobas (C$)** y planes base sin precio. | No (manual, reemplazar `<<...>>`) |

### 2. Paquetes consolidados históricos (verificados por `scripts/build-sql.mjs --check`)
| Archivo | Propósito |
|---|---|
| `SETUP.sql` | Paquete histórico de instalación inicial (hasta `00030`). Para clones nuevos preferí `INSTALAR-BASE.sql`. |
| `ACTUALIZAR.sql` | Paquete incremental parcial histórico (no cubre todas las migraciones; revisar antes de usar). |
| `FASE2.sql` | Módulo CRM de clientes y recepción (Fase 2). |
| `COMPATIBILIDAD-CRM.sql` | Compatibilidad CRM entre `repository` y `bank_accounts_split` (`00022`). |
| `LECTURA-CAJA.sql` | Funciones de lectura financiera para `bank_accounts_split`. |
| `LECTURA-RESERVAS.sql` | Lectura de reservas y asistencia. |
| `COBROS-GASTOS.sql` | Registro de cobros y gastos. |
| `DEUDAS-ABONOS.sql` | Control de deudas y abonos de clientes. |
| `VUELTO-ABONOS.sql` | Cálculo de vuelto y abonos en caja. |
| `SALDO-CLIENTE.sql` | Consulta de saldo de cliente. |
| `PLAN-CUENTA.sql` | Vinculación de planes y cuentas. |
| `SEGURIDAD-ACCESOS.sql` | Reglas de seguridad y acceso de personal. |
| `EJEMPLOS-CAJA-OPCIONAL.sql` | Datos de ejemplo opcionales para caja (no ejecutar en producción). |

### 3. Scripts de diagnóstico (sólo lectura / auditoría manual)
| Archivo | Propósito |
|---|---|
| `DIAGNOSTICO-ESCRITURA-FINANCIERA.sql` | Comprueba firmas y permisos del escritor financiero. |
| `DIAGNOSTICO-FINANZAS.sql` | Diagnóstico puntual del esquema financiero (sin referencias en código; conservado como apoyo). |
| `DIAGNOSTICO-RESERVA.sql` | Diagnóstico puntual del flujo de reservas (sin referencias en código; conservado como apoyo). |
