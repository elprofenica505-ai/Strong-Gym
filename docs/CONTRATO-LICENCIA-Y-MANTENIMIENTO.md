# CONTRATO DE LICENCIA DE USO DE SOFTWARE Y SERVICIOS DE MANTENIMIENTO

**Contrato N.°:** `[SG-2026-001]`  
**Producto:** Plataforma Web de Gestión Integral para Gimnasios *(arquitectura base Strong Gym — v1.0)*  
**Versión de plantilla:** 1.0 — Diciembre 2026  

> **AVISO IMPORTANTE (uso interno — revisar antes de firmar):**  
> Este documento es una **plantilla contractual profesional** redactada a partir de las características técnicas reales del repositorio y del marco legal vigente de la República de Nicaragua. **No sustituye asesoría legal.** Antes de firmarlo con un cliente, se recomienda: (1) completar todos los campos entre corchetes `[...]`; (2) marcar con `X` las opciones elegidas y eliminar las no aplicables; (3) someterlo a revisión de un abogado y/o contador en Nicaragua (en especial aspectos fiscales y monetarios); y (4) eliminar este recuadro.

---

## CUADRO RESUMEN (CARÁTULA)

### 1. Identificación de las Partes

| Dato | EL LICENCIANTE (Proveedor / Desarrollador) | EL LICENCIATARIO (El Gimnasio / Cliente) |
|---|---|---|
| **Marca comercial** | `El Profe Nica 505` | `[Nombre comercial del gimnasio]` |
| **Nombre legal / Razón social** | `[Nombre completo o razón social]` | `[Nombre completo o razón social]` |
| **Representante legal** | `[Nombre completo / N/A si es persona natural]` | `[Nombre completo del representante legal]` |
| **Cédula de identidad / Pasaporte** | `[001-XXXXXX-XXXXA]` | `[001-XXXXXX-XXXXA]` |
| **Número RUC** *(si aplica)* | `[Número RUC o N/A]` | `[Número RUC o N/A]` |
| **Domicilio / Sede autorizada** | `[Dirección completa, ciudad, departamento, Nicaragua]` | `[Dirección exacta de la única sede autorizada]` |
| **Correo electrónico oficial** | `[correo@dominio.com]` | `[correo@gimnasio.com]` |
| **Teléfono / WhatsApp oficial** | `[+505 XXXX-XXXX]` | `[+505 XXXX-XXXX]` |
| **Dominio / URL del Sistema** | — | `[https://www.tugimnasio.com o subdominio asignado]` |

### 2. Resumen Económico y de Vigencia

| Concepto | Monto en Córdobas (C$) | Ref. mantenimiento de valor (USD)* | Periodicidad |
|---|---:|---:|---|
| **Licencia de uso anual (12 meses)** | **C$ 21,974.58** | US$ 600.00 | Pago anual (por cada período de 12 meses) |
| **Mantenimiento mensual** | **C$ 2,014.34** | US$ 55.00 | Mensual anticipado |
| *Subtotal mantenimiento (12 meses)* | *C$ 24,172.04* | *US$ 660.00* | *12 cuotas de C$ 2,014.34* |
| **Total acumulado primer año (12 meses)** | **C$ 46,146.62** | **US$ 1,260.00** | *Licencia + 12 meses de mantenimiento* |

*\*Todos los precios, cobros y pagos se pactan y liquidan exclusivamente en **Córdobas (C$)**. La columna de referencia en USD se incluye únicamente como base de mantenimiento de valor al tipo de cambio oficial del Banco Central de Nicaragua (BCN) vigente para 2026 (**C$ 36.6243 por US$ 1.00**; ver Cláusula 4.5). Los centavos pueden variar levemente por redondeo al sumar 12 cuotas mensuales individuales.*

| Parámetro operativo | Condición |
|---|---|
| **Duración de la licencia** | **12 meses calendario** contados desde la fecha del Acta de Entrega (Anexo C) |
| **Alcance geográfico / sedes** | **1 única sede física** (la indicada en esta carátula) |
| **Arquitectura de despliegue** | **Instancia dedicada e independiente** (repositorio privado, base de datos PostgreSQL/Supabase propia y despliegue web Vercel propio; sin compartir datos con otros gimnasios) |
| **Modalidad de pago de licencia** | `[ ]` 100% anticipado (C$ 21,974.58) · `[ ]` 50% firma / 50% entrega (C$ 10,987.29 + C$ 10,987.29) · `[ ]` Otra *(ver Cláusula 4.3)* |
| **Día de pago del mantenimiento** | Del día `1` al día `[5]` de cada mes calendario |
| **Impuestos** | `[ ]` Montos netos (más IVA/impuestos si aplican) · `[ ]` Impuestos incluidos · `[ ]` Régimen cuota fija / exento |
| **Cuenta bancaria para pagos** | Banco: `[Nombre del banco]` · Cuenta: `[Número]` · Moneda: **Córdobas (C$)** · Titular: `[Nombre]` |
| **Lugar y fecha de suscripción** | `[Managua]`, República de Nicaragua, a los `[DD]` días del mes de `[mes]` de `[2026]` |

---

## COMPARECENCIA

En la ciudad de **`[Managua]`**, República de Nicaragua, a los **`[DD]`** días del mes de **`[mes]`** del año **`[2026]`**, comparecen libre y voluntariamente:

1. Por una parte, **`[Nombre completo / Razón social del Licenciante]`**, mayor de edad, `[estado civil]`, `[profesión u oficio]`, de este domicilio, identificado(a) con cédula de identidad número **`[001-XXXXXX-XXXXA]`** *(actuando en nombre propio / en calidad de representante legal de `[Razón social]`, RUC `[N.°]`, según acredita con `[datos del poder]`)*, titular comercial de la marca **`El Profe Nica 505`**, a quien en adelante se le denominará **«EL LICENCIANTE»**.
2. Por otra parte, **`[Nombre completo / Razón social del Licenciatario]`**, mayor de edad, `[estado civil]`, `[profesión u oficio]`, del domicilio de `[ciudad/departamento]`, identificado(a) con cédula de identidad número **`[001-XXXXXX-XXXXA]`** *(actuando en nombre propio / en calidad de representante legal de `[Razón social del gimnasio]`, RUC `[N.°]`, según acredita con `[datos del poder]`)*, propietario(a) u operador(a) del establecimiento comercial denominado **`[Nombre comercial del gimnasio]`**, a quien en adelante se le denominará **«EL LICENCIATARIO»**.

Cuando se haga referencia conjunta a ambos comparecientes se les denominará **«LAS PARTES»**. Ambas Partes declaran tener la capacidad legal suficiente y necesaria para contratar y obligarse en los términos del presente instrumento, y convienen celebrar este **Contrato de Licencia de Uso de Software y Servicios de Mantenimiento** (en adelante, el **«CONTRATO»**), conforme a los antecedentes y cláusulas siguientes:

---

## ANTECEDENTES

1. **EL LICENCIANTE** es desarrollador y legítimo titular de los derechos patrimoniales de explotación sobre una plataforma informática web y aplicación web progresiva (*PWA*) de gestión integral para gimnasios (en adelante, el **«SISTEMA»**), desarrollada principalmente con Next.js, React, TypeScript, Tailwind CSS y PostgreSQL sobre Supabase, con soporte bilingüe español/inglés.
2. **EL LICENCIATARIO** opera un gimnasio dedicado a la prestación de servicios de acondicionamiento físico y actividades afines, y ha manifestado su interés en obtener una licencia temporal de uso del **SISTEMA** —en una instancia dedicada, limpia y personalizada con su propia identidad visual—, así como el servicio de mantenimiento técnico mensual asociado.
3. **LAS PARTES** dejan constancia de que **EL LICENCIATARIO** ha conocido previamente una demostración o descripción detallada de las funcionalidades del **SISTEMA** y comprende que la operación se realiza bajo un esquema de **licencia anual con mantenimiento mensual**, y **no** bajo un esquema de compraventa del código fuente ni de desarrollo exclusivo.

---

## CLÁUSULAS

### PRIMERA. Objeto del Contrato y Naturaleza de la Licencia

1.1. **Otorgamiento de licencia.** Mediante el presente Contrato, **EL LICENCIANTE** concede a **EL LICENCIATARIO**, y este acepta, una licencia de uso sobre el **SISTEMA** con carácter **no exclusivo, intransferible, temporal (12 meses), limitado a una (1) única sede física y revocable** en los supuestos establecidos en este Contrato, para ser utilizada exclusivamente en la administración y operación comercial propia del gimnasio identificado en la Carátula.

1.2. **No es venta de código fuente.** El presente Contrato **NO** constituye una compraventa, cesión ni transferencia de propiedad intelectual sobre el **SISTEMA**, su código fuente, su código objeto, sus migraciones o esquemas de base de datos, sus funciones SQL, sus scripts de automatización ni su arquitectura. Todos dichos elementos permanecen bajo la titularidad exclusiva de **EL LICENCIANTE** (y de los respectivos titulares de bibliotecas o componentes de terceros con licencia abierta).

1.3. **Instancia dedicada (sin multiinquilino).** El **SISTEMA** se despliega en una instancia independiente asignada exclusivamente a **EL LICENCIATARIO** (repositorio de código privado administrado por **EL LICENCIANTE**, proyecto de base de datos independiente y despliegue web independiente), completamente vacía de datos de terceros al momento de su entrega. No se compartirán bases de datos, usuarios, registros financieros ni fotografías con otros gimnasios.

1.4. **Sedes o sucursales adicionales.** La licencia cubre únicamente la sede señalada en la Carátula. Si **EL LICENCIATARIO** desea operar el **SISTEMA** en una segunda sede, sucursal o marca distinta, deberá contratar una licencia adicional mediante un nuevo contrato o adenda escrita.

1.5. **Crédito de desarrollo.** **EL LICENCIATARIO** conservará visible de forma discreta en el pie de página del **SISTEMA** la atribución técnica *«Desarrollado por El Profe Nica 505»* (o la marca vigente de **EL LICENCIANTE**), salvo pacto expreso en contrario por escrito.

---

### SEGUNDA. Alcance Funcional y Exclusiones

2.1. **Módulos incluidos.** El **SISTEMA** comprende los módulos funcionales detallados en el **Anexo A**, que de manera resumida abarcan:
- **a) Sitio web público y PWA bilingüe (español/inglés):** página de inicio informativa, horarios semanales con filtros, tienda pública con carrito y vitrina interactiva, checkout con registro de orden y reporte manual de referencia de pago, formularios de contacto, clase de prueba y boletín, páginas legales base (en borrador), metadatos SEO y capacidad de instalación en celulares como *Progressive Web App* (PWA).
- **b) Portal de clientes (`/mi-cuenta`):** registro e inicio de sesión (exclusivo para mayores de 18 años con verificación de fecha de nacimiento), recuperación de acceso, reserva y cancelación de clases (con control de cupo en base de datos para evitar sobreventa y ventana de cancelación configurable, por defecto 3 horas antes), carnet/QR, consulta de plan vigente y saldos, historial de progreso y acceso a la biblioteca de ejercicios y rutina asignada.
- **c) Panel de administración y operación (`/panel`):** módulos de Inicio (resumen y KPIs), Clientes y recepción (CRM, fichas con o sin cuenta web, check-in manual y QR, categorías automáticas, importación de clientes, progreso, medidas corporales inmutables, metas, rutinas, consentimiento de salud y cuestionario tipo PAR-Q en borrador, planes nutricionales gestionados únicamente por personal autorizado), Ventas (presencial, productos, pedidos online con alertas en tiempo real, prospectos/embudo, mensajes y **Asistente ARM**), Caja (apertura/cierre de turno, arqueo, movimientos, efectivo/vuelto, comprobantes internos imprimibles y anulaciones controladas con reversión de stock y vigencia), Finanzas (cuentas por cobrar/deudas y abonos, gastos, cuentas y transferencias, informes financieros, estado de resultados y exportación Excel/PDF), Clases y reservas (horarios, generación de sesiones y bloqueos), Inventario (productos, stock y compras), Equipo y roles (`superadmin`, `admin`, `cashier`, `trainer`, `member`, autenticación de dos factores obligatoria para personal y bitácoras de auditoría), Configuración (disciplinas, planes, tarifas, categorías y moneda) y Ayuda/herramientas (incluyendo reportes internos).
- **d) Asistente ARM (sin IA externa):** el chat web integrado es un asistente interno **determinista**, basado únicamente en las preguntas, respuestas y textos que el administrador configure en el panel, con bandeja de atención para el personal y captura opcional de prospectos. **No** utiliza inteligencia artificial generativa externa ni realiza envíos automáticos por WhatsApp o correo.
- **e) Biblioteca de ejercicios (conjuntos de datos de terceros):** se importa desde el panel por un administrador con autenticación de dos factores (2FA) a partir de sus fuentes externas oficiales (*RepDB* y *free-exercise-db*). Su uso está permitido únicamente dentro del **SISTEMA**, manteniendo la atribución visible exigida por sus licencias; queda prohibida su extracción o redistribución masiva por separado.

2.2. **Exclusiones expresas.** Salvo contratación independiente mediante adenda y presupuesto aprobado, el **SISTEMA** y este Contrato **NO** incluyen:
- **a)** Pasarela de pagos en línea con cobro automático de tarjetas de crédito/débito ni integración con terminales POS o bancos (los pedidos online se confirman manualmente por el personal tras verificar la referencia de pago).
- **b)** Facturación fiscal o facturación electrónica autorizada por la Dirección General de Ingresos (DGI); los comprobantes generados por el **SISTEMA** son únicamente de control interno.
- **c)** Publicación o desarrollo de aplicaciones nativas en *Google Play Store* o *Apple App Store* (el **SISTEMA** se instala desde el navegador como PWA).
- **d)** Automatización de mensajes por *WhatsApp Business API*, envíos de SMS o integraciones con inteligencia artificial externa.
- **e)** Integración con hardware de terceros (torniquetes, lectores biométricos, impresoras fiscales o lectores RFID), salvo escaneo de códigos QR estándar mediante cámara compatible.
- **f)** Integración con sistemas contables, ERP o software de nómina externos.
- **g)** Fotografía profesional, diseño de logotipo/identidad de marca, redacción publicitaria o asesoría legal, contable, tributaria, médica o nutricional.

---

### TERCERA. Implementación, Personalización Inicial y Entrega

3.1. **Personalización incluida.** Dentro del precio de la licencia inicial (C$ 21,974.58), **EL LICENCIANTE** realizará por una sola vez la puesta en marcha del **SISTEMA**, que comprende:
- **a)** Creación y configuración de la instancia dedicada (base de datos limpia sin datos de terceros, despliegue web privado/en producción y variables de entorno).
- **b)** Carga de los datos institucionales del gimnasio (nombre comercial, razón social, dirección, enlace/coordenadas de Google Maps, teléfono, WhatsApp, correo, redes sociales, horarios de atención y moneda).
- **c)** Sustitución del logotipo e íconos de marca y de hasta **veintiún (21) archivos de imagen** del local y servicios suministrados por **EL LICENCIATARIO** en las dimensiones/formatos indicados por **EL LICENCIANTE**.
- **d)** Creación del usuario administrador principal y acompañamiento para activar su autenticación en dos factores (2FA/MFA).
- **e)** Importación inicial de la biblioteca de ejercicios (una vez activo el 2FA).
- **f)** Vinculación del dominio web propio en caso de que **EL LICENCIATARIO** ya lo haya adquirido y facilite el acceso DNS correspondiente.
- **g)** Activación de las rutinas estándar de monitoreo y respaldo automático contempladas en el Anexo B.
- **h)** **`[Dos (2)]`** sesiones de capacitación `[remotas por videollamada / presenciales en la sede]` de hasta **`[90 minutos]`** cada una, dirigidas al propietario y personal operativo designado.

3.2. **Entrega de insumos por EL LICENCIATARIO.** **EL LICENCIATARIO** deberá entregar completos y en formato digital los datos comerciales, logotipo en alta resolución y fotografías del local dentro de los **`[diez (10)]`** días hábiles siguientes a la firma de este Contrato. **EL LICENCIATARIO** garantiza que es propietario o cuenta con autorización expresa (incluyendo derechos de imagen de personas retratadas) sobre todo el material que suministre.

3.3. **Plazo de puesta en marcha.** **EL LICENCIANTE** entregará el **SISTEMA** operativo en un plazo estimado de **`[diez (10) a quince (15)]`** días hábiles, contados a partir de que se cumplan ambas condiciones: (i) recepción del pago inicial de la licencia, y (ii) recepción completa de los insumos señalados en la cláusula 3.2. Cualquier demora en la entrega de insumos, aprobaciones o accesos DNS prorrogará automáticamente el plazo de entrega por el mismo tiempo.

3.4. **Carga de catálogos y socios.** Las disciplinas, horarios, planes, precios, productos, personal y cuentas bancarias se cargan directamente desde el panel de administración y son responsabilidad de **EL LICENCIATARIO** (con la guía inicial brindada en la capacitación). Si **EL LICENCIATARIO** requiere migración masiva de socios desde hojas de cálculo, **EL LICENCIANTE** apoyará mediante el importador integrado hasta **`[300]`** registros siempre que el archivo se entregue limpio y en la plantilla provista; la digitación o depuración manual de datos se cotizará aparte.

3.5. **Revisión y Acta de Entrega.** Puesto en marcha el **SISTEMA**, **EL LICENCIATARIO** dispondrá de **`[cinco (5)]`** días hábiles para verificar su funcionamiento conforme al Anexo A y reportar por escrito cualquier defecto crítico que impida su operación. Transcurrido dicho plazo sin observaciones por escrito —o desde el momento en que **EL LICENCIATARIO** comience a registrar clientes, ventas o reservas reales—, el **SISTEMA** se tendrá por aceptado y **LAS PARTES** suscribirán el **Acta de Entrega y Aceptación (Anexo C)**.

---

### CUARTA. Vigencia, Precio, Forma de Pago y Renovación

4.1. **Vigencia.** El presente Contrato y la licencia de uso tendrán una vigencia de **doce (12) meses calendario (un año)**, contados a partir de la fecha de firma del **Acta de Entrega y Aceptación (Anexo C)** *(o a partir del `[DD/MM/2026]` si ya se encuentra en producción)*.

4.2. **Precio y contraprestación.** Como contraprestación por la licencia de uso y los servicios de mantenimiento, **EL LICENCIATARIO** se obliga a pagar a **EL LICENCIANTE**:
- **a) Licencia de uso anual (12 meses):** la suma de **VEINTIÚN MIL NOVECIENTOS SETENTA Y CUATRO CÓRDOBAS CON 58/100 (C$ 21,974.58)** *(ref. mantenimiento de valor BCN 2026: US$ 600.00)*.
- **b) Mantenimiento mensual:** la suma de **DOS MIL CATORCE CÓRDOBAS CON 34/100 (C$ 2,014.34)** mensuales *(ref. mantenimiento de valor BCN 2026: US$ 55.00)*, pagaderos durante los doce (12) meses de vigencia (equivalente anual de **C$ 24,172.04**; ref. US$ 660.00, sujeto a redondeo de centavos).
- **c) Total anual de referencia:** sumando la licencia anual (C$ 21,974.58) y las doce cuotas mensuales de mantenimiento (C$ 24,172.04), la inversión total del período de doce meses asciende a **CUARENTA Y SEIS MIL CIENTO CUARENTA Y SEIS CÓRDOBAS CON 62/100 (C$ 46,146.62)** *(ref. mantenimiento de valor BCN 2026: US$ 1,260.00)*.

4.3. **Forma y calendario de pago de la licencia (C$ 21,974.58).** Marcar la opción convenida:
- `[ ]` **Opción A — Pago único anticipado:** 100% (**C$ 21,974.58** / ref. US$ 600.00) a la firma de este Contrato, previo al inicio de la implementación.
- `[ ]` **Opción B — Dos tractos (50% / 50%):** cincuenta por ciento (**C$ 10,987.29** / ref. US$ 300.00) a la firma de este Contrato para iniciar la implementación, y el cincuenta por ciento restante (**C$ 10,987.29** / ref. US$ 300.00) contra la firma del Acta de Entrega y previo a la habilitación definitiva en producción (en un plazo máximo de `[15]` días calendario tras la puesta a disposición).
- `[ ]` **Opción C — Esquema especial pactado:** `[Detallar fechas y montos exactos]`.

4.4. **Pago del mantenimiento mensual (C$ 2,014.34).** La primera cuota mensual vencerá el día **`[5]`** del mes calendario siguiente a la firma del Acta de Entrega *(o en la fecha `[DD/MM/2026]`)*, y las cuotas sucesivas se pagarán **por adelantado** dentro de los primeros **`[cinco (5)]`** días calendario de cada mes. Todo pago deberá acreditarse enviando copia del comprobante bancario o recibo por el canal oficial (WhatsApp o correo electrónico).

4.5. **Moneda de pago exclusiva (Córdobas) y mantenimiento de valor.** Conforme a la legislación monetaria y de protección al consumidor vigente de la República de Nicaragua (incluyendo la Ley Monetaria, la Ley Orgánica del BCN / normativa cambiaria aplicable y las disposiciones del Banco Central de Nicaragua vigentes desde 2025), **todos los precios, facturas, recibos, cobros y pagos derivados de este Contrato se expresan y se liquidan exclusivamente en Córdobas (C$)**, moneda de curso legal. El cobro o pago en moneda extranjera dentro del territorio nacional queda descartado. En caso de pactarse **mantenimiento de valor** respecto al dólar estadounidense conforme a la ley, únicamente en su condición de referencia indexatoria, el monto en córdobas se determinará al **tipo de cambio oficial publicado por el BCN vigente en la fecha efectiva de pago** (para el año 2026: **C$ 36.6243 por US$ 1.00**). *(Nota: revisar con asesoría legal local antes de firmar si conviene suprimir o conservar la referencia de mantenimiento de valor.)*

4.6. **Impuestos.** Según la opción marcada en la Carátula, si por el régimen tributario aplicable correspondiera trasladar el Impuesto al Valor Agregado (IVA) o practicar retenciones fiscales de ley, **LAS PARTES** cumplirán conforme a la normativa de la DGI vigente y entregarán los soportes y constancias de retención correspondientes dentro del mes fiscal en curso.

4.7. **No reembolsabilidad.** Una vez iniciada la implementación o entregado el **SISTEMA**, los montos pagados por concepto de licencia anual y de mensualidades de mantenimiento ya devengadas o del mes en curso **no son reembolsables**, incluso si **EL LICENCIATARIO** decide dejar de utilizar el **SISTEMA** antes de cumplir los doce (12) meses, salvo incumplimiento grave y comprobado imputable a **EL LICENCIANTE** que impida la operación del **SISTEMA**.

4.8. **Mora, período de gracia y suspensión.** Si **EL LICENCIATARIO** no efectúa un pago en su fecha de vencimiento:
- **a)** Dispondrá de un período de gracia de **`[cinco (5)]`** días calendario sin suspensión, durante el cual **EL LICENCIANTE** emitirá un recordatorio por escrito (WhatsApp y/o correo).
- **b)** Vencido el día **`[diez (10)]`** de atraso (inclusive), **EL LICENCIANTE** podrá notificar advertencia formal de suspensión con **`[cinco (5)]`** días calendario adicionales para regularizar.
- **c)** Cumplidos **`[quince (15)]`** días calendario de mora sin pago, **EL LICENCIANTE** podrá **suspender temporalmente el acceso operativo al SISTEMA** (manteniendo intactos y resguardados los datos de **EL LICENCIATARIO**). La suspensión no exime del pago de las cuotas vencidas ni de la cuota del mes en curso.
- **d)** La reactivación se realizará dentro de las `[24 a 48]` horas hábiles posteriores a la verificación del pago total pendiente `[más un cargo administrativo de reactivación de C$ 0.00 / C$ 915.61 únicamente si la suspensión supera 15 días]`.
- **e)** Si la mora persiste por más de **`[treinta (30)]`** días calendario continuos (o **`[cuarenta y cinco (45)]`** días acumulados), **EL LICENCIANTE** podrá dar por terminado el Contrato conforme a la Cláusula Duodécima, respetando el plazo de entrega/exportación de datos allí previsto.

4.9. **Renovación (a partir del mes 13).** Al menos **`[treinta (30)]`** días calendario antes del vencimiento del plazo de doce (12) meses, **EL LICENCIANTE** notificará por escrito la fecha de vencimiento y las condiciones de renovación para el siguiente período anual (tarifa de licencia anual de **C$ 21,974.58** y mantenimiento mensual de **C$ 2,014.34**, salvo que **EL LICENCIANTE** notifique un ajuste razonable de precios con al menos **`[sesenta (60)]`** días calendario de antelación). La renovación requerirá:
- `[ ]` **Confirmación expresa y pago** de la nueva licencia anual antes de la fecha de vencimiento *(recomendado)*.
- `[ ]` **Renovación automática por períodos iguales de 12 meses**, salvo aviso escrito de no renovación enviado por cualquiera de **LAS PARTES** con al menos `[30]` días de antelación.

De no renovarse, el servicio y el derecho de uso concluirán al vencer el mes 12, aplicándose el procedimiento de salida y entrega de datos de la Cláusula Duodécima.

---

### QUINTA. Servicio de Mantenimiento Mensual y Soporte Técnico

5.1. **Vínculo con la licencia.** La cuota mensual de **C$ 2,014.34** es indispensable para sostener la operación continua, el monitoreo, los respaldos, las actualizaciones de seguridad y el soporte técnico del **SISTEMA** durante los doce (12) meses de vigencia. Si **EL LICENCIATARIO** decide suspender el pago del mantenimiento, **EL LICENCIANTE** quedará relevado de mantener activa la instancia en la nube, el monitoreo, los respaldos y el soporte, aplicándose la cláusula 4.8.

5.2. **Servicios incluidos.** El mantenimiento mensual comprende (ver detalle en el **Anexo B**):
- **a)** Administración técnica básica de la instancia dedicada (despliegues, variables de entorno y verificación de salud).
- **b)** Corrección de errores (*bugs*) y defectos funcionales reproducibles del código base entregado.
- **c)** Actualizaciones menores de estabilidad y parches críticos de seguridad en el código y dependencias.
- **d)** Monitoreo automatizado de disponibilidad de la base de datos y alertas de errores técnicos (mediante GitHub Actions y/o Sentry con notificaciones internas, configurados sin transmitir datos personales de socios).
- **e)** Respaldos automáticos periódicos (diarios) de las tablas operativas de la base de datos pública con retención de hasta **`[90]`** días, guardados en el repositorio privado de la instancia. *Nota técnica:* las contraseñas cifradas y factores de verificación en dos pasos (2FA) son gestionados directamente por el servicio de autenticación de Supabase y no se incluyen en el volcado SQL; ante una restauración desde cero, los usuarios deberán restablecer su contraseña y reactivar su 2FA.
- **f)** Soporte técnico para el propietario y personal autorizado de **EL LICENCIATARIO** (consultas de uso y ajustes menores de textos o configuración), por un tope de hasta **`[cuatro (4)]`** horas mensuales no acumulables, en horario laboral de **`[lunes a viernes de 8:00 a.m. a 5:00 p.m., hora de Nicaragua]`**, a través de los canales oficiales (WhatsApp y correo electrónico).

5.3. **Tiempos objetivo de respuesta.** Los niveles de atención (Prioridades P1 a P4) se detallan en el **Anexo B**. Dichos plazos representan tiempos objetivo de primera respuesta y gestión diligente, no una garantía absoluta de resolución inmediata cuando el fallo dependa de proveedores externos.

5.4. **Trabajos fuera del mantenimiento.** No están cubiertos por la cuota de **C$ 2,014.34** y deberán cotizarse y aprobarse aparte por escrito:
- **a)** Desarrollo de nuevos módulos, pantallas, reglas de negocio o reportes a la medida.
- **b)** Integraciones con terceros no incluidas en el Anexo A (pasarelas de pago, WhatsApp Business API, contabilidad, biométricos, etc.).
- **c)** Rediseños visuales integrales o cambios completos de identidad/galería posteriores a la entrega (más allá de ajustes puntuales menores).
- **d)** Atención directa a socios o visitantes finales del gimnasio.
- **e)** Digitación o carga masiva de productos, clientes, horarios o movimientos contables.
- **f)** Reparación de problemas originados por manipulación indebida de la base de datos, uso negligente, compartición de credenciales, falta de 2FA o fallas en los equipos, navegadores o conexión a internet de **EL LICENCIATARIO**.
- **g)** Soporte presencial fuera de `[la ciudad de Managua]` o fuera del horario pactado (se cotizarán honorarios y viáticos).

5.5. **Ventanas de mantenimiento.** **EL LICENCIANTE** podrá realizar mantenimientos programados que impliquen breves interrupciones, preferiblemente en horarios de baja actividad (madrugada o domingo), avisando a **EL LICENCIATARIO** con al menos `[24]` horas de anticipación, salvo emergencias críticas de seguridad.

---

### SEXTA. Infraestructura de Terceros, Dominio y Límites de Uso

6.1. **Proveedores externos.** El **SISTEMA** se apoya en servicios de infraestructura en la nube de terceros, principalmente **Vercel** (alojamiento y despliegue web), **Supabase** (base de datos PostgreSQL, autenticación y tiempo real), **GitHub** (repositorio privado y flujos automatizados de monitoreo/respaldo), **Sentry** (registro técnico de errores, cuando esté activo), y opcionalmente **Cloudflare Turnstile** (protección anti-spam) y un proveedor **SMTP** (para correos con dominio propio).

6.2. **Responsabilidad sobre costos de infraestructura.** **LAS PARTES** acuerdan el esquema de titularidad y pago de los servicios de terceros conforme a la tabla del **Anexo B**. En todos los casos:
- **a)** La cuota mensual de **C$ 2,014.34** cubre la gestión técnica y el uso estándar de la instancia dentro de los límites del plan base indicado en el Anexo B (dimensionado para un gimnasio de una sola sede con operación normal).
- **b)** Si por crecimiento del tráfico, almacenamiento de base de datos, consumo de ancho de banda, necesidad de funciones comerciales adicionales (p. ej. *Vercel Pro*, *Supabase Pro* o servidor SMTP dedicado) o por **cambio en las tarifas o políticas de uso de dichos proveedores**, se requiere contratar o escalar a un plan de pago superior, **EL LICENCIANTE** lo notificará por escrito con al menos `[15]` días de anticipación (adjuntando el detalle del costo del proveedor). El costo adicional del plan superior será asumido por **`[EL LICENCIATARIO / LAS PARTES según acuerdo en adenda]`**.
- **c)** Las cuentas de infraestructura críticas podrán mantenerse bajo la administración técnica de **EL LICENCIANTE** (como cuentas aisladas dedicadas a esta instancia) o a nombre de **EL LICENCIATARIO**, según se indique en el Anexo B.

6.3. **Dominio web propio.** El nombre de dominio (ej. `.com` o `.ni`) es propiedad exclusiva de **EL LICENCIATARIO**. Su registro y renovación anual corren por cuenta de **`[EL LICENCIATARIO]`** *(el registro y renovación oscilan normalmente según el registrador; **EL LICENCIANTE** no será responsable por la pérdida de un dominio por falta de renovación de su titular)*.

6.4. **Disponibilidad de terceros.** **EL LICENCIANTE** no garantiza disponibilidad del 100% ni asume responsabilidad por interrupciones, lentitud, pérdidas temporales o cambios técnicos atribuibles a Vercel, Supabase, GitHub, Cloudflare, registradores DNS, proveedores de correo, proveedores de internet o redes eléctricas. En tales eventos, **EL LICENCIANTE** actuará con diligencia para informar a **EL LICENCIATARIO** y coordinar la recuperación una vez restablecido el proveedor.

6.5. **Conjuntos de datos y recursos de terceros.** La biblioteca de ejercicios proviene de fuentes externas (*RepDB* y *free-exercise-db*); su continuidad y exactitud dependen de sus respectivos autores y mantenedores. Las fotografías propias del gimnasio se almacenan dentro de la aplicación (no incluye servicio ilimitado de almacenamiento de archivos multimedia).

---

### SÉPTIMA. Propiedad Intelectual y Restricciones de Uso

7.1. **Derechos de EL LICENCIANTE.** Conforme a la **Ley N.° 312, Ley de Derecho de Autor y Derechos Conexos** de la República de Nicaragua (incluyendo la protección de los programas de cómputo en su forma fuente y objeto, documentación y estructuras de bases de datos), todos los derechos morales y patrimoniales sobre el **SISTEMA**, sus diseños base, actualizaciones, parches y mejoras desarrolladas antes o durante la vigencia de este Contrato pertenecen exclusivamente a **EL LICENCIANTE**.

7.2. **Prohibiciones expresas.** Queda estrictamente prohibido a **EL LICENCIATARIO** (directamente o a través de empleados o terceros):
- **a)** Copiar, clonar, reproducir, distribuir, publicar, vender, revender, sublicenciar, arrendar, prestar, pignorar o ceder el **SISTEMA** o sus accesos a terceros.
- **b)** Utilizar el **SISTEMA** para prestar servicios a otros gimnasios, franquicias, sucursales no autorizadas o negocios distintos al indicado en la Carátula.
- **c)** Descompilar, desensamblar, descifrar o aplicar ingeniería inversa al **SISTEMA**, o intentar extraer su código fuente, scripts SQL o esquema de base de datos para replicarlo o construir un producto competidor.
- **d)** Suprimir, ocultar o alterar avisos de derechos de autor, licencias de código abierto o la atribución visible de la biblioteca de ejercicios (*RepDB*), ni extraer masivamente dicho catálogo para redistribuirlo.
- **e)** Utilizar el **SISTEMA** para actividades ilícitas, fraudulentas, envío de correo no deseado (*spam*) o almacenamiento de contenido que infrinja derechos de terceros.

7.3. **Derechos de EL LICENCIATARIO.** **EL LICENCIATARIO** es propietario exclusivo de sus marcas, nombres comerciales, logotipos, fotografías, textos propios, dominio web y de toda la **información y datos de negocio** que ingrese o genere en el **SISTEMA** (socios, asistencias, ventas, cobros, inventario, reportes). **EL LICENCIATARIO** otorga a **EL LICENCIANTE** únicamente una autorización limitada y temporal para alojar, procesar y mostrar dichos materiales con el único fin de operar el **SISTEMA** durante la vigencia de este Contrato.

7.4. **Incumplimiento de propiedad intelectual.** La violación de la cláusula 7.2 constituye causal de terminación inmediata del Contrato sin reembolso alguno, sin perjuicio del derecho de **EL LICENCIANTE** de ejercer las acciones civiles y legales que correspondan y reclamar la indemnización de daños y perjuicios comprobados.

---

### OCTAVA. Protección de Datos Personales y Confidencialidad

8.1. **Marco normativo.** **LAS PARTES** se obligan a cumplir, en lo que a cada una corresponda, la **Ley N.° 787, Ley de Protección de Datos Personales**, y su Reglamento (**Decreto N.° 36-2012**) de la República de Nicaragua.

8.2. **Roles y responsabilidades sobre los datos.**
- **a) EL LICENCIATARIO como Responsable del Fichero de Datos:** es el único responsable legal de los datos personales, financieros y de salud (peso, altura, edad, sexo, medidas corporales, objetivos, respuestas de cuestionarios de salud y planes de entrenamiento/nutrición) que recabe de sus socios, prospectos y personal. En consecuencia, le corresponde exclusivamente:
  1. Obtener el consentimiento libre, expreso e informado de los titulares (y en especial el consentimiento expreso para **datos sensibles/de salud**).
  2. Cumplir la restricción de edad mínima (18 años para cuentas de cliente web) o recabar la autorización legal correspondiente en el ámbito presencial de su gimnasio.
  3. Revisar, completar y aprobar con su propio abogado los textos legales públicos del sitio (*Política de Privacidad*, *Términos y Condiciones*, *Política de Cookies*, aviso de consentimiento de salud y cuestionario PAR-Q), reconociendo que los incluidos en el **SISTEMA** son **borradores base** que deben adaptarse a la realidad de su negocio.
  4. Atender en tiempo y forma las solicitudes de acceso, rectificación, cancelación u oposición (derechos ARCO) que presenten los titulares.
  5. Gestionar la inscripción y actualización de sus ficheros de datos ante la Dirección de Protección de Datos Personales (**DIPRODAP**) u autoridad competente, conforme al artículo 22 de la Ley N.° 787 y cuando resulte administrativamente exigible.
- **b) EL LICENCIANTE como Encargado / Proveedor técnico del tratamiento:** tratará los datos almacenados en la instancia únicamente para prestar los servicios de despliegue, soporte, mantenimiento, corrección de errores y respaldo previstos en este Contrato. **EL LICENCIANTE tiene estrictamente prohibido** vender, alquilar, divulgar, transferir a terceros no autorizados o **reutilizar o copiar datos personales o fotografías de EL LICENCIATARIO para otro gimnasio o cliente**, ni siquiera con fines de prueba o demostración.

8.3. **Medidas de seguridad (art. 11, Ley N.° 787).** **EL LICENCIANTE** mantendrá las medidas técnicas y organizativas razonables integradas en el **SISTEMA**, entre ellas: aislamiento en instancia dedicada, repositorio privado para código y respaldos, comunicaciones cifradas por HTTPS, control de acceso por roles, seguridad a nivel de fila (RLS) en la base de datos, cookies de sesión seguras, obligatoriedad de 2FA/MFA para personal administrativo y configuración del monitoreo de errores para evitar el envío de datos personales (PII) o cuerpos de petición en las alertas.

8.4. **Transferencia y alojamiento internacional.** **EL LICENCIATARIO** reconoce y autoriza expresamente que, para el funcionamiento en la nube, los datos podrán alojarse y procesarse en servidores de los subencargados tecnológicos indicados en la Cláusula Sexta ubicados fuera de Nicaragua (por ejemplo, Estados Unidos — `us-east-1` / `us-west-2` / `iad1`), comprometiéndose a informar de ello en su Política de Privacidad.

8.5. **Notificación de incidentes de seguridad.** En caso de que cualquiera de **LAS PARTES** detecte un acceso no autorizado, filtración o brecha de seguridad que comprometa datos personales alojados en el **SISTEMA**, lo notificará a la otra Parte a la mayor brevedad posible y en todo caso dentro de las **`[24 a 48]`** horas posteriores a su confirmación, describiendo el alcance conocido y las medidas de contención adoptadas. **LAS PARTES** cooperarán de buena fe para contener el incidente; la decisión y redacción de notificaciones a los titulares afectados corresponderá a **EL LICENCIATARIO** como responsable del fichero.

8.6. **Secreto profesional y confidencialidad (art. 12, Ley N.° 787).** Toda información personal, comercial, financiera, técnica, tarifas, credenciales y configuraciones intercambiadas con motivo de este Contrato tendrá carácter estrictamente confidencial y no podrá revelarse a terceros sin autorización previa y por escrito, salvo requerimiento judicial o de autoridad competente. Esta obligación **sobrevive a la terminación del presente Contrato** por cinco (5) años respecto a información comercial y de manera permanente respecto al secreto profesional y datos personales.

---

### NOVENA. Obligaciones Adicionales de las Partes

9.1. **Obligaciones de EL LICENCIANTE:**
- **a)** Entregar y mantener el **SISTEMA** con diligencia profesional conforme a los Anexos A y B.
- **b)** Mantener las claves de administrador de infraestructura bajo resguardo seguro y con doble factor activo.
- **c)** Informar oportunamente a **EL LICENCIATARIO** sobre mantenimientos programados, incidentes relevantes o cambios críticos en proveedores externos.
- **d)** Facilitar la exportación de los datos operativos de **EL LICENCIATARIO** al finalizar el Contrato conforme a la Cláusula Duodécima.

9.2. **Obligaciones de EL LICENCIATARIO:**
- **a)** Pagar puntualmente la licencia anual y las cuotas mensuales de mantenimiento.
- **b)** Custodiar sus contraseñas, no compartir cuentas de usuario entre distintas personas, y **mantener obligatoriamente activa la verificación en dos pasos (2FA/MFA)** en todas las cuentas con permisos de administración o caja/superadmin.
- **c)** Dar de baja o revocar de inmediato el acceso de cualquier empleado, cajero o entrenador que deje de laborar en el gimnasio.
- **d)** Verificar manualmente la acreditación real de cada transferencia bancaria o comprobante antes de confirmar un pedido online o registrar un pago como recibido.
- **e)** Contar con equipos, navegadores actualizados y conexión a internet adecuados en su establecimiento.
- **f)** Descargar periódicamente, como buena práctica adicional, sus reportes maestros o respaldos en Excel si desea conservar copias locales propias.

9.3. **Acceso técnico de soporte (`superadmin`).** Para fines exclusivos de soporte técnico, mantenimiento, aplicación de actualizaciones, diagnósticos de emergencia y verificación de respaldos, **EL LICENCIANTE** podrá mantener acceso técnico administrativo (en la infraestructura y/o una cuenta de rol `superadmin` protegida con 2FA). **EL LICENCIANTE** se compromete a no consultar ni modificar registros operativos o financieros del gimnasio salvo solicitud expresa de **EL LICENCIATARIO** o emergencia técnica documentada.

---

### DÉCIMA. Descargo de Responsabilidad Médica, Nutricional, Fiscal y Contable

10.1. **Salud, entrenamiento y nutrición.** El **SISTEMA** ofrece herramientas de apoyo administrativo y seguimiento (registro de medidas, cuestionario basado en PAR-Q, biblioteca de ejercicios y gestión de planes nutricionales por parte del personal autorizado). **No constituye un dispositivo médico ni brinda diagnóstico, tratamiento o prescripción médica o nutricional.** Cualquier evaluación física, rutina de ejercicios o plan alimenticio asignado a un socio es responsabilidad exclusiva de **EL LICENCIATARIO** y del personal profesional o entrenador que lo elabore o apruebe. **EL LICENCIATARIO** mantendrá indemne a **EL LICENCIANTE** frente a cualquier reclamo por lesiones, problemas de salud o daños sufridos por socios.

10.2. **Contabilidad y obligaciones fiscales.** Los módulos de Caja, Finanzas, comprobantes, arqueos y reportes están diseñados como apoyo para el control interno del gimnasio. No sustituyen la contabilidad formal, la emisión de facturas autorizadas ante la DGI ni la asesoría de un contador público autorizado. **EL LICENCIATARIO** es el único responsable de la exactitud de los montos que registre y de sus declaraciones y pagos tributarios.

---

### UNDÉCIMA. Garantía Limitada y Limitación de Responsabilidad

11.1. **Garantía de funcionamiento.** Durante la vigencia del Contrato y siempre que **EL LICENCIATARIO** se encuentre al día en el pago de su licencia y mantenimiento mensual, **EL LICENCIANTE** garantiza que el **SISTEMA** funcionará sustancialmente conforme a las especificaciones del Anexo A. Ante cualquier defecto reproducible en el código base, la obligación y remedio principal de **EL LICENCIANTE** consistirá en corregirlo o proporcionar una solución alternativa funcional razonable conforme al Anexo B.

11.2. **Límites de la garantía.** Debido a la naturaleza del software y de los servicios en la nube, **EL LICENCIANTE** no garantiza que el **SISTEMA** esté completamente libre de errores menores ni que opere de forma ininterrumpida el 100% del tiempo. La garantía no aplica a fallas provocadas por uso indebido, negligencia de usuarios, pérdida de claves, equipos incompatibles, cortes de internet/energía o fallas de terceros.

11.3. **Tope de responsabilidad.** En la máxima medida permitida por la legislación de la República de Nicaragua, y salvo casos de dolo o culpa grave comprobada:
- **a)** La responsabilidad total y acumulada de **EL LICENCIANTE** por cualquier reclamación contractual o extracontractual derivada de este Contrato **no excederá el monto total efectivamente pagado por EL LICENCIATARIO durante los últimos `[doce (12) / seis (6)]` meses** inmediatamente anteriores al hecho que dio origen al reclamo.
- **b)** Ninguna de **LAS PARTES** responderá por daños indirectos, incidentales, punitivos, pérdida de imagen o lucro cesante (incluyendo pérdida de ventas, ganancias esperadas o clientela).

---

### DUODÉCIMA. Terminación Anticipada y Portabilidad de Datos

12.1. **Causales de terminación.** El presente Contrato podrá darse por terminado antes de su vencimiento por:
- **a)** Mutuo acuerdo escrito entre **LAS PARTES**.
- **b)** Incumplimiento grave de cualquiera de las obligaciones esenciales de este Contrato, si la Parte incumplidora no lo subsana dentro de los **`[quince (15)]`** días calendario siguientes a la recepción de un requerimiento escrito.
- **c)** Mora de **EL LICENCIATARIO** superior al plazo indicado en la cláusula 4.8 inciso (e).
- **d)** Infracción de la Cláusula Séptima (Propiedad Intelectual y Restricciones de Uso) o de la Cláusula Octava (confidencialidad y uso indebido de datos), caso en el cual la terminación podrá ser **inmediata** mediante notificación escrita.
- **e)** Decisión unilateral de **EL LICENCIATARIO**, notificada por escrito con al menos **`[treinta (30)]`** días calendario de anticipación, sin derecho a reembolso de la licencia anual ni de las cuotas mensuales ya pagadas o en curso, y debiendo cancelar cualquier saldo vencido hasta la fecha efectiva de baja.

12.2. **Entrega y portabilidad de datos.** Concluido el Contrato por vencimiento o terminación anticipada, **EL LICENCIANTE** pondrá a disposición de **EL LICENCIATARIO**, durante un plazo de **`[treinta (30)]`** días calendario, una exportación de sus datos operativos en formato estructurado y legible (**Excel `.xlsx` y/o respaldo SQL/CSV de las tablas públicas**), sin incluir el código fuente del **SISTEMA** ni las contraseñas cifradas o tokens de autenticación. La solicitud y entrega se coordinarán en cumplimiento de la Ley N.° 787. En caso de que **EL LICENCIATARIO** requiera migración técnica asistida hacia otro proveedor, dicho servicio se cotizará por separado.

12.3. **Desactivación y eliminación definitiva.** Transcurrido el plazo de **`[treinta (30)]`** días calendario señalado en la cláusula 12.2 (y previa notificación recordatoria con al menos `[5]` días de antelación), **EL LICENCIANTE** podrá desactivar permanentemente la instancia y eliminar de forma irreversible los datos y respaldos de **EL LICENCIATARIO** de los servidores y repositorios bajo su control, emitiendo constancia escrita de eliminación si **EL LICENCIATARIO** la solicita.

12.4. **Cese de uso y liberación de dominio.** Al terminar el Contrato, cesa de inmediato el derecho de **EL LICENCIATARIO** a usar el **SISTEMA** y se revocarán los accesos. Si **EL LICENCIATARIO** utiliza un dominio web propio, **EL LICENCIANTE** desvinculará el dominio del despliegue para que **EL LICENCIATARIO** pueda conservarlo y redirigirlo libremente.

---

### DECIMOTERCERA. Caso Fortuito y Fuerza Mayor

Ninguna de **LAS PARTES** será responsable por el retraso o incumplimiento de sus obligaciones (excepto las obligaciones de pago ya devengadas) cuando ello se deba a eventos de caso fortuito o fuerza mayor, tales como desastres naturales, terremotos, huracanes, incendios, cortes prolongados de energía eléctrica o telecomunicaciones, actos o disposiciones de autoridad, conflictos sociales o caídas globales de proveedores de infraestructura en la nube. La Parte afectada notificará a la otra tan pronto como sea razonablemente posible. Si el evento se prolonga por más de `[sesenta (60)]` días calendario continuos, cualquiera de **LAS PARTES** podrá dar por terminado el Contrato mediante aviso escrito.

---

### DECIMOCUARTA. Independencia, Cesión, Comunicaciones y Disposiciones Generales

14.1. **Independencia de las Partes.** Este Contrato no crea relación laboral, sociedad, asociación, franquicia, mandato ni agencia entre **LAS PARTES**. Cada Parte asume de forma exclusiva sus propias obligaciones laborales, de seguridad social y fiscales.

14.2. **Cesión.** **EL LICENCIATARIO** no podrá ceder ni transferir este Contrato ni la licencia otorgada (ni total ni parcialmente, incluso por venta del establecimiento) sin el consentimiento previo y por escrito de **EL LICENCIANTE**. **EL LICENCIANTE** podrá apoyarse en proveedores tecnológicos y ceder este Contrato a una sociedad o entidad vinculada, siempre que se respeten íntegramente las obligaciones y la confidencialidad aquí pactadas, notificando a **EL LICENCIATARIO**.

14.3. **Notificaciones.** Toda comunicación, aviso de cobro, solicitud de soporte formal o notificación relativa a este Contrato se considerará válida cuando se envíe por escrito a los correos electrónicos y/o números de WhatsApp oficiales consignados en la Carátula, o se entregue físicamente en los domicilios declarados. Cualquier cambio de contacto deberá notificarse con al menos `[5]` días hábiles de anticipación.

14.4. **Modificaciones.** Cualquier reforma, ampliación o excepción a este Contrato deberá constar por escrito en una adenda firmada por ambas **PARTES**.

14.5. **Integridad y prelación.** El presente Contrato, junto con su Carátula y los **Anexos A, B y C**, constituye el acuerdo íntegro entre **LAS PARTES** y sustituye cualquier conversación, cotización o propuesta verbal o escrita anterior sobre el mismo objeto. En caso de discrepancia entre el cuerpo del Contrato y sus anexos, prevalecerá el cuerpo del Contrato, salvo mención expresa en contrario.

14.6. **Divisibilidad.** Si alguna cláusula fuere declarada nula o inaplicable por autoridad competente, las demás cláusulas conservarán plena validez y eficacia.

---

### DECIMOQUINTA. Ley Aplicable y Resolución de Controversias

15.1. **Ley aplicable.** El presente Contrato se regirá e interpretará de conformidad con las leyes de la República de Nicaragua (incluyendo el Código Civil, Código de Comercio, Ley N.° 312, Ley N.° 787 y su Reglamento Decreto N.° 36-2012, y la Ley Orgánica del Banco Central de Nicaragua y su normativa monetaria vigente).

15.2. **Arreglo directo.** Ante cualquier desacuerdo o controversia derivada de la interpretación, ejecución o terminación de este Contrato, **LAS PARTES** procurarán resolverla de buena fe mediante negociación directa durante un plazo de **`[quince (15)]`** días calendario contados desde la notificación escrita del conflicto.

15.3. **Vía de resolución definitiva.** De no alcanzarse acuerdo en dicho plazo, **LAS PARTES** optan por *(marcar una opción)*:
- `[ ]` **Opción 1 — Jurisdicción ordinaria:** someter la controversia a los juzgados y tribunales civiles/mercantiles competentes de la ciudad de **`[Managua]`**, República de Nicaragua, renunciando a cualquier otro fuero.
- `[ ]` **Opción 2 — Mediación previa y jurisdicción ordinaria:** someter la controversia a un proceso de mediación conforme a la **Ley N.° 540 (Ley de Mediación y Arbitraje)** ante un centro autorizado en `[Managua]`, y en caso de no lograrse acuerdo, acudir a los juzgados y tribunales competentes de `[Managua]`.

---

## FIRMAS

En fe de lo anterior, leído íntegramente el presente Contrato por ambas **PARTES**, y encontrándolo conforme con su voluntad, lo firman en **dos (2) ejemplares originales** de un mismo tenor y valor legal, en la ciudad de **`[Managua]`**, República de Nicaragua, a los **`[DD]`** días del mes de **`[mes]`** de **`[2026]`**.

| Por EL LICENCIANTE | Por EL LICENCIATARIO |
|---|---|
| <br><br>__________________________________________ | <br><br>__________________________________________ |
| **Nombre:** `[Nombre completo]` | **Nombre:** `[Nombre completo]` |
| **Cargo / Marca:** `[Titular / Rep. Legal — El Profe Nica 505]` | **Cargo / Gimnasio:** `[Propietario / Rep. Legal — Nombre]` |
| **Cédula:** `[001-XXXXXX-XXXXA]` | **Cédula:** `[001-XXXXXX-XXXXA]` |

*(Opcional — si se firma como documento privado con testigos, o bien puede autenticarse ante notario público)*:

| Testigo 1 | Testigo 2 |
|---|---|
| <br><br>__________________________________________ | <br><br>__________________________________________ |
| **Nombre:** `[Nombre completo]` | **Nombre:** `[Nombre completo]` |
| **Cédula:** `[Número de cédula]` | **Cédula:** `[Número de cédula]` |

---

# ANEXO A — DESCRIPCIÓN TÉCNICA Y MÓDULOS DEL SISTEMA

**Contrato N.°:** `[SG-2026-001]` · **Cliente:** `[Nombre comercial del gimnasio]`

### A.1. Ficha técnica base

| Componente | Especificación |
|---|---|
| **Tipo de software** | Aplicación web responsiva (desde celular hasta escritorio) + PWA instalable |
| **Idiomas** | Bilingüe: español (`/es`) e inglés (`/en`) |
| **Tecnologías principales** | Next.js 16, React 19, TypeScript, Tailwind CSS v4, PostgreSQL (Supabase) |
| **Autenticación y seguridad** | Supabase Auth, cookies `httpOnly`, MFA/2FA obligatorio para personal, RLS por fila, validación servidor (Zod), límites de abuso (*rate limit*) y protección anti-spam |
| **Despliegue** | Instancia dedicada e independiente (Vercel + Supabase + repositorio privado) |
| **Moneda operativa interna** | Córdobas (C$) en la configuración estándar *(sujeta a normativa monetaria vigente)* |

### A.2. Catálogo de módulos incluidos

| Área | Módulo | Funcionalidades principales |
|---|---|---|
| **Web pública** | Inicio / Landing | Portada, disciplinas, beneficios, planes, entrenadores, galería, comunidad, opiniones, suplementos, preguntas frecuentes, normas, mapa Google Maps y contacto directo a WhatsApp |
| **Web pública** | Horarios y reservas | Calendario semanal interactivo con filtros por disciplina y enlace a reserva |
| **Web pública** | Tienda y checkout | Catálogo público con carrito, vitrina interactiva 3D, creación de orden con validación de stock/precio en servidor y envío de referencia de pago (verificación manual por personal) |
| **Web pública** | Captación y legal | Formularios de contacto, clase de prueba y boletín; páginas base en borrador de Privacidad, Términos y Cookies; SEO y vista previa al compartir |
| **Web pública** | Asistente ARM | Chat web interno determinista (encendido/apagado desde el panel), respuestas configurables por palabras clave en ES/EN y captura opcional de prospectos *(sin IA externa ni envío automático a WhatsApp)* |
| **Cliente** | Mi cuenta (`/mi-cuenta`) | Registro/ingreso (+18 años), recuperación de contraseña, próximas reservas, cancelación (por defecto hasta 3 h antes), historial, carnet/QR, plan vigente y saldos |
| **Cliente** | Progreso y ejercicios | Consulta de medidas/metas/asistencia, biblioteca de ejercicios con fotos y vista de rutina asignada |
| **Panel** | 1. Inicio | Resumen operativo diario, indicadores clave (KPIs) y gráficos de tendencia |
| **Panel** | 2. Clientes y recepción | CRM de fichas (con o sin cuenta web), check-in manual y escáner QR, etiquetas, categorías automáticas, historial de asistencia, progreso y medidas inmutables, consentimiento de salud, cuestionario PAR-Q (borrador), planes nutricionales solo por personal autorizado e importador de clientes |
| **Panel** | 3. Ventas | Venta presencial, venta de productos, gestión de pedidos online (con alertas en tiempo real), seguimiento de prospectos (embudo), mensajes de contacto y bandeja del Asistente ARM |
| **Panel** | 4. Caja | Apertura y cierre de turno, arqueo, historial paginado de movimientos, efectivo y vuelto, comprobantes internos imprimibles *(no fiscales)* y anulación controlada con reversión de stock y vigencia |
| **Panel** | 5. Finanzas | Cuentas por cobrar (deudas y abonos), gastos por categoría, cuentas de dinero y transferencias, informes financieros, estado de resultados (P&L) y exportación a Excel/PDF (incluye exportación maestra `.xlsx`) |
| **Panel** | 6. Clases y reservas | Control de reservas, asistencia y ausencias (`no_show`), grilla de horarios, generación de sesiones futuras y bloqueos de calendario |
| **Panel** | 7. Inventario | Catálogo de productos con imagen, compras/reposición, existencias y movimientos de stock |
| **Panel** | 8. Equipo y roles | Gestión de personal, entrenadores, asignaciones, turnos y solicitudes de acceso; roles (`superadmin`, `admin`, `cashier`, `trainer`, `member`); bitácoras de auditoría |
| **Panel** | 9. Configuración | Disciplinas, planes y modalidades, tarifas, reglas de categorías y ajustes monetarios/permisos de caja |
| **Panel** | 10. Ayuda y herramientas | Guía de uso, reportes internos administrativos, importación de biblioteca de ejercicios y herramientas especiales |
| **Entrenador** | 11. Mis clientes | Vista restringida para entrenadores: clientes asignados, registro/consulta de asistencia, progreso y solicitudes de acceso |

### A.3. Resumen rápido: NO incluido en esta versión
Pasarela automática de tarjetas · Facturación fiscal/electrónica DGI · App nativa en Play Store / App Store · WhatsApp Business API / SMS · Inteligencia artificial externa · Hardware biométrico / torniquetes / impresoras fiscales · Contabilidad externa · Fotografía / diseño de logo / asesoría legal o médica.

---

# ANEXO B — MANTENIMIENTO, SLA E INFRAESTRUCTURA DE TERCEROS

**Contrato N.°:** `[SG-2026-001]` · **Cuota mensual:** **C$ 2,014.34** *(ref. BCN: US$ 55.00)*

### B.1. Matriz de mantenimiento (incluido vs. cotizable aparte)

| Actividad | Incluido en C$ 2,014.34/mes | Cotización aparte |
|---|:---:|:---:|
| Corrección de errores (*bugs*) del código base | **Sí** | — |
| Parches de seguridad y actualizaciones menores de estabilidad | **Sí** | — |
| Administración técnica de despliegue y monitoreo automatizado | **Sí** | — |
| Respaldos automáticos diarios de tablas públicas (retención hasta 90 días) | **Sí** | — |
| Soporte técnico a personal autorizado (hasta `[4]` h/mes en horario laboral) | **Sí** | Si excede el tope |
| Ajustes menores de texto o configuración puntual | **Sí** *(dentro del tope)* | — |
| Nuevos módulos, pantallas o reportes personalizados | — | **Sí** |
| Integraciones externas (pagos, WhatsApp API, IA, biométricos, ERP) | — | **Sí** |
| Rediseño visual completo o cambio masivo de fotografías post-entrega | — | **Sí** |
| Soporte directo a socios finales o digitación masiva de datos | — | **Sí** |
| Visitas presenciales fuera de `[Managua]` o fuera de horario | — | **Sí** |

### B.2. Niveles de atención (SLA objetivo)

**Horario estándar:** `[Lunes a viernes, 8:00 a.m. a 5:00 p.m., hora de Nicaragua (UTC-6), excluyendo feriados nacionales. Emergencias P1 los sábados: 8:00 a.m. a 12:00 m.]`  
**Canales oficiales:** WhatsApp `[+505 XXXX-XXXX]` · Correo `[correo@dominio.com]`

| Prioridad | Definición | Primera respuesta objetivo | Meta de contención / seguimiento |
|---|---|---:|---|
| **P1 — Crítica** | Sistema completamente caído o imposibilidad total de ingresar/cobrar/registrar | **`[2 a 4]` horas hábiles** | Atención prioritaria y actualizaciones periódicas hasta restaurar |
| **P2 — Alta** | Falla grave en un módulo importante, pero el gimnasio puede seguir operando con alternativa | **`[8]` horas hábiles** | Resolución o alternativa en `[1 a 2]` días hábiles |
| **P3 — Normal** | Error menor, detalle visual o consulta de uso que no detiene la operación | **`[24]` horas hábiles** | Resolución en `[3 a 5]` días hábiles |
| **P4 — Baja** | Mejora menor estética o solicitud no urgente | **`[48]` horas hábiles** | Planificada en siguiente ventana de mantenimiento |

### B.3. Titularidad y costos de infraestructura de terceros *(marcar lo acordado)*

| Servicio | Función | Plan base / referencia | ¿Quién asume el plan base? | ¿Quién asume un escalamiento a plan superior? |
|---|---|---|---|---|
| **Vercel** | Alojamiento web / SSL | `[ ]` Pro · `[ ]` Base gestionada | `[ ]` Incluido en C$ 2,014.34 · `[ ]` Cliente | `[ ]` Cliente · `[ ]` Adenda |
| **Supabase** | Base de datos PostgreSQL / Auth | `[ ]` Free · `[ ]` Pro | `[ ]` Incluido en C$ 2,014.34 · `[ ]` Cliente | `[ ]` Cliente · `[ ]` Adenda |
| **GitHub** | Repositorio **privado** + backups/monitoreo | Privado | `[ ]` Incluido en C$ 2,014.34 · `[ ]` Cliente | `[ ]` Cliente · `[ ]` Adenda |
| **Sentry** *(opc.)* | Registro técnico de errores | Developer / Base | `[ ]` Incluido en C$ 2,014.34 · `[ ]` No activo | `[ ]` Cliente · `[ ]` Adenda |
| **Dominio web** | Ej. `tugimnasio.com` | Anual | `[ ]` Cliente · `[ ]` Licenciante | `[ ]` Cliente |
| **Correo SMTP** *(opc.)* | Envío con dominio propio | Según proveedor | `[ ]` Cliente · `[ ]` No activo | `[ ]` Cliente |
| **Cloudflare Turnstile** *(opc.)* | Anti-spam en formularios | Base | `[ ]` Incluido en C$ 2,014.34 · `[ ]` No activo | `[ ]` Cliente |

*(Nota: el repositorio que almacena el código y los respaldos automáticos deberá mantenerse **siempre privado**.)*

---

# ANEXO C — ACTA DE ENTREGA, PUESTA EN MARCHA Y ACEPTACIÓN

**Contrato N.°:** `[SG-2026-001]`  
**Fecha de entrega:** `[DD]` de `[mes]` de `[2026]`  
**URL en producción:** `[https://...]`  
**Sede autorizada:** `[Nombre y dirección del gimnasio]`  

### C.1. Lista de verificación

- `[ ]` Instancia dedicada en producción accesible por HTTPS, sin datos de terceros.
- `[ ]` Datos del gimnasio personalizados (nombre, dirección, mapa, teléfono/WhatsApp, horarios, redes).
- `[ ]` Logotipo, íconos PWA y fotografías del local cargados.
- `[ ]` Cuenta de administrador principal creada y **autenticación en dos factores (2FA/MFA) activada**.
- `[ ]` Biblioteca de ejercicios importada correctamente con su atribución visible.
- `[ ]` Asistente ARM configurado en estado inicial (`[ ]` encendido · `[ ]` apagado).
- `[ ]` Cuentas de dinero / cajas iniciales configuradas y verificadas.
- `[ ]` Páginas legales base revisadas/pendientes de validación legal por **EL LICENCIATARIO**.
- `[ ]` Repositorio en modo **privado**, monitoreo y respaldos automáticos verificados.
- `[ ]` Capacitación inicial impartida (`[ ]` sesión 1 · `[ ]` sesión 2).
- `[ ]` Prueba básica de funcionamiento realizada (ingreso, reserva, cliente, caja/comprobante).

### C.2. Fechas clave de vigencia y pagos

| Hito | Fecha |
|---|---|
| **Inicio de vigencia de la licencia (12 meses)** | `[DD/MM/2026]` |
| **Vencimiento de la licencia anual** | `[DD/MM/2027]` |
| **Estado del pago de licencia (C$ 21,974.58)** | `[ ]` Cancelado 100% · `[ ]` 50% recibido / 50% (C$ 10,987.29) pagado hoy · `[ ]` Otro |
| **Vencimiento de la 1.ª cuota de mantenimiento (C$ 2,014.34)** | `[DD/MM/2026]` |

### C.3. Observaciones menores *(si existen; no bloquean la aceptación)*

`[Ninguna / detallar observaciones menores y fecha estimada de ajuste]`

---

Con la firma de la presente Acta, **EL LICENCIATARIO** declara recibir a satisfacción el **SISTEMA** en condiciones operativas conforme al Contrato N.° `[SG-2026-001]`, dando inicio formal al período de vigencia de doce (12) meses y al servicio de mantenimiento mensual.

| Entregado por (EL LICENCIANTE) | Recibido conforme por (EL LICENCIATARIO) |
|---|---|
| <br><br>__________________________________________ | <br><br>__________________________________________ |
| **Nombre:** `[Nombre completo]` | **Nombre:** `[Nombre completo]` |
| **Cédula:** `[001-XXXXXX-XXXXA]` | **Cédula:** `[001-XXXXXX-XXXXA]` |
| **Fecha:** `[DD/MM/2026]` | **Fecha:** `[DD/MM/2026]` |
