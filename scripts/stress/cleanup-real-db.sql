-- ============================================================
--  CLEANUP — datos de PRUEBA de la base REAL (proyecto Supabase)
--  Borra SOLO lo marcado: [PRUEBA], @stronggym.test, pm_prueba_*, acc_prueba_*
--  Orden por dependencias FK (children antes que parents).
--  Reversible: no toca datos reales del dueño.
--  Ejecutar cuando la prueba termine para entregar la base limpia.
-- ============================================================

BEGIN;

-- 1) Transacciones de prueba (account_id de prueba).
--    Se borran primero: transactions.account_id -> bank_accounts RESTRICT.
DELETE FROM public.transactions
WHERE account_id LIKE 'acc_prueba_%'
   OR destination_account_id LIKE 'acc_prueba_%';

-- 2) Movimientos de stock de prueba.
--    qty/entradas iniciales (note '[PRUEBA]') + ventas/compras de prueba.
--    stock_movements.transaction_id -> transactions RESTRICT; product_id -> products RESTRICT;
--    client_id -> gym_clients RESTRICT.
DELETE FROM public.stock_movements
WHERE note LIKE '[PRUEBA]%'
   OR request_id IN (
       SELECT sm.request_id
       FROM public.stock_movements sm
       JOIN public.transactions t ON t.id = sm.transaction_id
       WHERE t.account_id LIKE 'acc_prueba_%'
   );

-- 3) Productos de prueba.
DELETE FROM public.products WHERE name LIKE '[PRUEBA]%';

-- 4) Clientes de prueba (gym_clients). client_cards se borra por CASCADE.
DELETE FROM public.gym_clients WHERE email LIKE '%@stronggym.test';

-- 5) Profiles de prueba (roles staff + clientes).
DELETE FROM public.profiles WHERE email LIKE '%@stronggym.test';

-- 6) Usuarios auth de prueba. profiles tiene ON DELETE CASCADE.
DELETE FROM auth.users WHERE email LIKE '%@stronggym.test';

-- 7) Métodos de pago de prueba.
DELETE FROM public.payment_methods WHERE id LIKE 'pm_prueba_%';

-- 8) Cuentas bancarias de prueba.
--    transactions ya borradas, así que RESTRICT de account_id no bloquea.
DELETE FROM public.bank_accounts WHERE id LIKE 'acc_prueba_%';

COMMIT;

-- ============================================================
--  VERIFICACIÓN (conteos tras cleanup — deberían coincidir con
--  la base original: auth_users=3, profiles=3, gym_clients=8,
--  products=5, bank_accounts=8, payment_methods=11, transactions=0,
--  stock_movements=5, cash_sessions=0)
-- ============================================================
SELECT
  (SELECT count(*) FROM auth.users)                      AS auth_users,
  (SELECT count(*) FROM public.profiles)                 AS profiles,
  (SELECT count(*) FROM public.gym_clients)              AS gym_clients,
  (SELECT count(*) FROM public.products)                 AS products,
  (SELECT count(*) FROM public.bank_accounts)            AS bank_accounts,
  (SELECT count(*) FROM public.payment_methods)          AS payment_methods,
  (SELECT count(*) FROM public.transactions)             AS transactions,
  (SELECT count(*) FROM public.stock_movements)          AS stock_movements,
  (SELECT count(*) FROM public.cash_sessions)            AS cash_sessions;
