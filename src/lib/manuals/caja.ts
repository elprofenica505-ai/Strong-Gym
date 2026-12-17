import type { ManualDeck } from "./types.ts";

/**
 * Manual operativo del rol Caja (18 diapositivas).
 * Fuente única de verdad para el visor interactivo (`/panel/ayuda`) y para
 * generar `docs/MANUAL-CAJA.pptx`. Todos los nombres, folios y montos de
 * ejemplo son ficticios; las tarifas de referencia reflejan la configuración
 * vigente y pueden ser actualizadas por administración.
 */
export const CAJA_MANUAL: ManualDeck = {
  role: "caja",
  title: "Manual de operación · Caja",
  shortTitle: "Manual de caja",
  description:
    "Guía paso a paso para iniciar sesión, abrir turno, cobrar planes, registrar entradas, vender productos, usar la libreta sin conexión y cerrar caja.",
  version: "1.0",
  updatedAt: "2026-12-17",
  pptxFilename: "MANUAL-CAJA.pptx",
  slides: [
    {
      id: "portada",
      kind: "cover",
      kicker: "Strong Fitness Gym · Guía oficial del personal",
      title: "Manual de operación",
      accent: "Caja",
      subtitle:
        "Todo lo que necesitás para atender recepción con seguridad: abrir tu turno, cobrar membresías, controlar entradas, vender productos y cuadrar tu efectivo al salir.",
      meta: [
        { label: "Rol", value: "Cajero / Recepción" },
        { label: "Moneda principal", value: "Córdobas (C$)" },
        { label: "Zona horaria", value: "Managua (CST)" },
        { label: "Extensión", value: "18 diapositivas" },
      ],
      audience:
        "Ejemplo ilustrativo con datos ficticios: cajera Sofía López · Fondo inicial C$1,000 · Ventas del turno C$945 · Cierre C$1,945.",
    },
    {
      id: "resumen-jornada",
      kind: "overview",
      section: "Panorama general",
      title: "Tu jornada en cuatro momentos",
      subtitle:
        "Cada turno queda aislado y trazado con tu usuario. Nadie más puede cobrar en tu caja ni ver tus totales salvo administración.",
      phases: [
        {
          number: "01",
          title: "Llegada y apertura",
          summary:
            "Ingresá con tu cuenta y código de 6 dígitos, contá el fondo de efectivo y abrí tu turno.",
          slides: "Diapositivas 3 a 6",
        },
        {
          number: "02",
          title: "Atención y cobro",
          summary:
            "Cobrá planes a clientes, recibí visitantes con pase del día y registrá ventas de productos.",
          slides: "Diapositivas 7 a 13",
        },
        {
          number: "03",
          title: "Control y respaldo",
          summary:
            "Entregá comprobantes internos, revisá tus movimientos y anotá en contingencia si falla la red.",
          slides: "Diapositivas 14 a 16",
        },
        {
          number: "04",
          title: "Arqueo y cierre",
          summary:
            "Contá el efectivo real, justificá cualquier diferencia y cerrá el turno para aprobación.",
          slides: "Diapositivas 17 y 18",
        },
      ],
      rules: [
        {
          title: "Tu sesión es personal",
          detail:
            "Nunca compartas contraseña, código ni turno abierto. La sesión de caja se bloquea tras 15 minutos sin actividad.",
        },
        {
          title: "Un solo turno activo",
          detail:
            "El sistema permite una única caja abierta a la vez. Si quedó el turno anterior sin cerrar, pedí que lo cierren primero.",
        },
        {
          title: "Conteo honesto al cerrar",
          detail:
            "No existe botón para rellenar el monto esperado. Si sobra o falta efectivo, dejá una nota clara del motivo.",
        },
        {
          title: "Nada se borra",
          detail:
            "Cada cobro confirmado queda registrado. Si cometiste un error, avisá a administración para gestionar la corrección.",
        },
      ],
    },
    {
      id: "ingreso",
      kind: "screen",
      section: "01 · Llegada y apertura",
      stepTag: "Paso 1",
      title: "Iniciar sesión y verificación",
      lead: "Entrá al sistema desde el navegador con tu correo asignado, contraseña y verificación en dos pasos.",
      image: "/images/manual/caja/02-ingreso.jpg",
      imageAlt: "Pantalla de inicio de sesión de Strong Fitness Gym",
      caption: "Ruta /es/ingresar · Acceso protegido con contraseña y código temporal.",
      imagePosition: "center",
      steps: [
        {
          title: "Escribí tu correo y contraseña",
          detail:
            "Usá únicamente la cuenta que administración creó con tu nombre. Evitá guardar tu contraseña en computadoras compartidas.",
        },
        {
          title: "Confirmá el código de 6 dígitos",
          detail:
            "Abrí tu app autenticadora en el celular e ingresá el código vigente para activar el acceso al panel.",
        },
        {
          title: "Atención a la inactividad",
          detail:
            "Si te alejás del mostrador durante 15 minutos seguidos, la sesión se cierra por seguridad; tu turno permanece abierto hasta que lo cerrés manualmente.",
        },
      ],
      callout: {
        tone: "info",
        label: "Primera vez",
        text: "Si cambiaste de teléfono o no tenés tu código de verificación, pedile a administración que reinicie tu acceso.",
      },
    },
    {
      id: "turno-cerrado",
      kind: "screen",
      section: "01 · Llegada y apertura",
      stepTag: "Paso 2",
      title: "Pantalla de turno cerrado",
      lead: "Al entrar al panel sin un turno abierto, el sistema bloquea las pantallas de cobro hasta que inicies tu jornada.",
      image: "/images/manual/caja/03-turno-cerrado.jpg",
      imageAlt: "Pantalla de bloqueo cuando el turno de caja está cerrado",
      caption: "El acceso a cobros y clientes se habilita solo después de abrir turno.",
      imagePosition: "center",
      steps: [
        {
          title: "Verificá la hora y tu nombre",
          detail:
            "El reloj se sincroniza con la hora oficial de Managua e identifica automáticamente el turno del día.",
        },
        {
          title: "Prepará el efectivo físico",
          detail:
            "Antes de pulsar el botón de apertura, contá billete por billete el fondo inicial que tenés en gaveta.",
        },
        {
          title: "Pulsá Iniciar turno",
          detail:
            "Se desplegará el formulario donde declarás el monto con el que arrancás el servicio. (Si no hay internet, arriba a la derecha tenés Libreta offline.)",
        },
      ],
      callout: {
        tone: "brand",
        label: "¿Por qué bloquea el panel?",
        text: "Así ningún cobro queda suelto sin responsable ni se mezcla con la caja de otro compañero.",
      },
    },
    {
      id: "abrir-turno-fondo",
      kind: "screen",
      section: "01 · Llegada y apertura",
      stepTag: "Paso 3",
      title: "Declarar el fondo inicial",
      lead: "Registrá exactamente cuánto dinero recibís al comenzar. Ese monto es la base de tu arqueo final.",
      image: "/images/manual/caja/03a-abrir-turno-fondo.jpg",
      imageAlt: "Formulario para ingresar el fondo inicial de apertura en córdobas",
      caption: "Ejemplo: Sofía López abre con C$1,000 de fondo inicial en efectivo.",
      imagePosition: "center",
      steps: [
        {
          title: "Ingresá el monto en córdobas",
          detail:
            "Escribí la cifra exacta que contaste (en el ejemplo, 1000). Si iniciás con gaveta vacía, ingresá 0.",
        },
        {
          title: "Agregá una nota si hace falta",
          detail:
            "Podés anotar quién te entregó el fondo o si hay detalle importante sobre billetes y monedas de cambio.",
        },
        {
          title: "Confirmá la apertura",
          detail:
            "Al guardar, el sistema registra la fecha, hora exacta y te lleva directo a tu pantalla de Inicio.",
        },
      ],
      callout: {
        tone: "warn",
        label: "Revisá antes de confirmar",
        text: "Una vez abierto el turno, el fondo inicial no se edita. Si digitaste mal, cerrá el turno de inmediato con una nota y avisá a administración.",
      },
    },
    {
      id: "turno-otro-usuario",
      kind: "screen",
      section: "01 · Llegada y apertura",
      stepTag: "Caso especial",
      title: "Turno abierto por otra persona",
      lead: "Si al ingresar ves este aviso, significa que el turno anterior todavía sigue activo.",
      image: "/images/manual/caja/03b-turno-otro-usuario.jpg",
      imageAlt: "Aviso cuando otro usuario mantiene el turno de caja abierto",
      caption: "El sistema muestra quién tiene el turno activo y a qué hora lo abrió.",
      imagePosition: "center",
      steps: [
        {
          title: "Leé el nombre y la hora",
          detail:
            "El aviso te indica exactamente qué compañero dejó la caja abierta para que podás coordinar rápido.",
        },
        {
          title: "Pedí que cierren ese turno",
          detail:
            "El responsable anterior (o un administrador) debe realizar el arqueo y cerrar su caja antes de continuar.",
        },
        {
          title: "Actualizá la pantalla",
          detail:
            "Cuando te confirmen el cierre, pulsá el botón de volver a comprobar para abrir tu propio turno.",
        },
      ],
      callout: {
        tone: "warn",
        label: "Regla estricta",
        text: "Nunca le pidas a un compañero que te deje su sesión abierta para seguir cobrando. Cada persona responde por lo que cobra.",
      },
    },
    {
      id: "inicio-activo",
      kind: "screen",
      section: "02 · Atención y cobro",
      stepTag: "Paso 4",
      title: "Tu pantalla de Inicio",
      lead: "Es tu tablero principal durante la jornada. Solo muestra los datos de tu turno actual y accesos directos a las tareas frecuentes.",
      image: "/images/manual/caja/04-inicio-activo.jpg",
      imageAlt: "Panel de inicio activo para el rol de cajero",
      caption: "Ruta /es/panel · Resumen exclusivo del turno abierto y menú lateral.",
      imagePosition: "top",
      steps: [
        {
          title: "Confirmá el estado del turno",
          detail:
            "En la parte superior ves tu saludo, la hora de Managua y desde qué hora está abierta tu caja.",
        },
        {
          title: "Usá los accesos rápidos",
          detail:
            "Con un toque entrás a cobrar un plan, buscar clientes, emitir un pase del día o abrir la libreta de contingencia.",
        },
        {
          title: "Navegá desde el menú lateral",
          detail:
            "En computadora está fijo a la izquierda; en celular tenés 4 accesos abajo y el menú lateral arriba a la izquierda (incluye este manual en Ayuda).",
        },
      ],
      callout: {
        tone: "info",
        label: "Privacidad entre turnos",
        text: "Aquí solo ves lo cobrado en tu turno. Los gráficos globales y acumulados de otros días quedan reservados para administración.",
      },
    },
    {
      id: "ventas-hub",
      kind: "screen",
      section: "02 · Atención y cobro",
      stepTag: "Paso 5",
      title: "Centro de Ventas",
      lead: "Desde esta pantalla elegís el tipo de atención: membresía presencial, visitante de paso, producto o pedido enviado desde la web.",
      image: "/images/manual/caja/05-ventas-hub.jpg",
      imageAlt: "Centro de Ventas con accesos a cobro presencial, pase rápido y productos",
      caption: "Ruta /es/panel/ventas · Punto de partida para cualquier cobro.",
      imagePosition: "top",
      steps: [
        {
          title: "Elegí la tarjeta según el cliente",
          detail:
            "Usá Venta presencial para clientes con ficha, Pase del día para visitas únicas y Productos para tienda o bebidas.",
        },
        {
          title: "Revisá Pedidos en línea",
          detail:
            "Cuando entra un pedido pendiente o por verificar, suena un aviso y se ilumina la campana y el banner superior.",
        },
        {
          title: "Atendé consultas si corresponde",
          detail:
            "También podés abrir prospectos, mensajes de contacto y el historial de ARM según te indique recepción.",
        },
      ],
      callout: {
        tone: "brand",
        label: "Atajo mental",
        text: "¿Entrena solo hoy y no quiere ficha? Pase del día. ¿Ya es cliente o compra plan? Venta presencial. ¿Lleva agua o artículo? Productos.",
      },
    },
    {
      id: "venta-presencial",
      kind: "screen",
      section: "02 · Atención y cobro",
      stepTag: "Paso 6",
      title: "Cobrar un plan a un cliente",
      lead: "Buscá al cliente por nombre, teléfono o número, elegí la tarifa oficial y confirmá el cobro para activar su vigencia al instante.",
      image: "/images/manual/caja/06-venta-presencial.jpg",
      imageAlt: "Flujo de venta presencial para cobrar membresía a un cliente registrado",
      caption: "Ruta /es/panel/ventas/presencial · Ejemplo: Gimnasio mensual C$650.",
      imagePosition: "top",
      steps: [
        {
          title: "Buscá o creá al cliente",
          detail:
            "Si ya existe, seleccionalo para ver su ficha y vigencia. Si es su primera inscripción, creale su ficha antes de cobrar.",
        },
        {
          title: "Seleccioná el plan y método de pago",
          detail:
            "Tocá la tarifa oficial (semanal, quincenal, mensual o boxeo) y elegí el método habilitado, por ejemplo efectivo en córdobas.",
        },
        {
          title: "Recibí el dinero y entregá vuelto",
          detail:
            "Ingresá cuánto te entrega el cliente para ver el vuelto exacto, revisá el resumen y confirmá una sola vez.",
        },
      ],
      callout: {
        tone: "info",
        label: "Tarifas oficiales",
        text: "Los precios vienen cargados desde administración. Si el sistema muestra un monto distinto al esperado, consultá antes de cobrar.",
      },
    },
    {
      id: "clientes-qr",
      kind: "screen",
      section: "02 · Atención y cobro",
      stepTag: "Paso 7",
      title: "Clientes y registro de entrada",
      lead: "Verificá rápido si una persona tiene su plan activo y registrá su asistencia escaneando su pase QR o de forma manual.",
      image: "/images/manual/caja/07-clientes-qr.jpg",
      imageAlt: "Directorio de clientes con buscador y registro de asistencia",
      caption: "Ruta /es/panel/clientes · Búsqueda rápida, estado y asistencia.",
      imagePosition: "top",
      steps: [
        {
          title: "Localizá la ficha",
          detail:
            "Escribí nombre, teléfono o número de cliente. La lista muestra su plan actual, categoría y estado de vigencia.",
        },
        {
          title: "Revisá antes de dejar pasar",
          detail:
            "Comprobá que el acceso de gimnasio (o disciplina) esté vigente y que la ficha no figure congelada o vencida.",
        },
        {
          title: "Marcá la entrada aparte del cobro",
          detail:
            "Escaneá el QR desde el teléfono del cliente o pulsá el registro manual. El cobro y la asistencia son acciones distintas: pagar no marca la visita automáticamente.",
        },
      ],
      callout: {
        tone: "brand",
        label: "Plan por vencer o vencido",
        text: "Si le faltan pocos días, recordale amablemente la fecha. Si ya venció, invitalo a renovar ahí mismo o pagar pase del día.",
      },
    },
    {
      id: "vigencias-calendarios",
      kind: "screen",
      section: "02 · Atención y cobro",
      stepTag: "Paso 8",
      title: "Cómo leer vigencias y calendarios",
      lead: "El calendario visual te evita hacer cuentas a mano y te muestra al instante qué días ya corrieron y cuáles le quedan al cliente.",
      image: "/images/manual/caja/08-vigencias-calendarios.jpg",
      imageAlt: "Calendario de vigencias de gimnasio y clases con colores por estado",
      caption: "Gimnasio y disciplinas como boxeo llevan su propia vigencia independiente.",
      imagePosition: "top",
      steps: [
        {
          title: "Rojo intenso con borde blanco",
          detail:
            "Marca el día de hoy cuando el cliente tiene vigencia activa. Rojo suave indica días que ya transcurrieron.",
        },
        {
          title: "Verde y azul",
          detail:
            "Verde son los días vigentes que le restan. Azul marca una próxima vigencia programada o la vista previa del plan que estás por cobrar.",
        },
        {
          title: "Accesos separados",
          detail:
            "Un cliente puede tener Gimnasio vigente y Boxeo vencido (o viceversa). Confirmá siempre el bloque que corresponde a su clase.",
        },
      ],
      callout: {
        tone: "info",
        label: "Renovación anticipada",
        text: "Si el cliente renueva antes de vencer, el sistema programa los nuevos días a continuación sin perder los que ya pagó.",
      },
    },
    {
      id: "pase-rapido",
      kind: "screen",
      section: "02 · Atención y cobro",
      stepTag: "Paso 9",
      title: "Pase del día sin ficha",
      lead: "Pensado para personas de paso que solo entrenan hoy o prueban el gimnasio sin dejar datos personales.",
      image: "/images/manual/caja/09-pase-rapido.jpg",
      imageAlt: "Formulario de cobro rápido para pase del día sin crear ficha",
      caption: "Ruta /es/panel/ventas/pase-rapido · Tarifa oficial vigente: C$60.",
      imagePosition: "top",
      steps: [
        {
          title: "Nombre opcional del visitante",
          detail:
            "Solo si querés escribir una referencia corta. No se piden correo, teléfono ni se crea cuenta en el directorio.",
        },
        {
          title: "Confirmá tarifa y efectivo recibido",
          detail:
            "El monto (C$60) se toma de la tarifa oficial. Escribí con cuánto paga para calcular el vuelto automáticamente.",
        },
        {
          title: "Emití el pase",
          detail:
            "El ingreso se suma a tu turno abierto y queda listo su comprobante interno en menos de un minuto.",
        },
      ],
      callout: {
        tone: "brand",
        label: "Qué NO crea este botón",
        text: "No crea ficha en Clientes, no genera historial de visitas ni prospectos. Si el visitante va a volver seguido, mejor creale su ficha.",
      },
    },
    {
      id: "venta-productos",
      kind: "screen",
      section: "02 · Atención y cobro",
      stepTag: "Paso 10",
      title: "Venta de productos",
      lead: "Registrá agua, bebidas, suplementos o accesorios desde el catálogo para que el dinero y el inventario siempre coincidan.",
      image: "/images/manual/caja/10-venta-productos.jpg",
      imageAlt: "Formulario de venta de producto con selección de cliente registrado o venta particular",
      caption: "Ruta /es/panel/ventas/productos · El stock se descuenta al confirmar.",
      imagePosition: "top",
      steps: [
        {
          title: "Elegí el producto y pulsá Vender",
          detail:
            "Verificá el precio y las unidades disponibles en pantalla antes de entregar el artículo.",
        },
        {
          title: "Cliente registrado o venta particular",
          detail:
            "Elegí Cliente registrado si querés vincularlo a su ficha, o Venta particular si es una compra rápida al mostrador.",
        },
        {
          title: "Indicá cantidad, método y confirmá",
          detail:
            "El sistema suma el cobro a tu caja y descuenta las unidades del inventario automáticamente.",
        },
      ],
      callout: {
        tone: "info",
        label: "Venta particular",
        text: "Al igual que el pase rápido, la venta particular no crea ficha de cliente ni prospecto; solo registra el ingreso y baja el stock.",
      },
    },
    {
      id: "comprobante",
      kind: "screen",
      section: "03 · Control y respaldo",
      stepTag: "Paso 11",
      title: "Comprobante interno",
      lead: "Cada pago confirmado genera un comprobante con folio único para respaldo tuyo y del cliente.",
      image: "/images/manual/caja/11-comprobante.jpg",
      imageAlt: "Vista de comprobante interno de cobro con folio y detalle",
      caption: "Respaldo interno numerado · Se puede mostrar en pantalla o imprimir.",
      imagePosition: "top",
      steps: [
        {
          title: "Revisá los datos al momento",
          detail:
            "Confirmá que coincidan el nombre (si aplica), concepto, fecha, hora y monto cobrado antes de despedir al cliente.",
        },
        {
          title: "Mostralo o imprimilo / guardá PDF",
          detail:
            "Usá Imprimir / guardar PDF para entregar constancia o dejá que el cliente le tome foto si no hay impresora activa.",
        },
        {
          title: "Volvé a consultarlo cuando quieras",
          detail:
            "Desde los movimientos de tu turno podés abrir nuevamente cualquier comprobante emitido durante tu jornada.",
        },
      ],
      callout: {
        tone: "info",
        label: "No es factura fiscal",
        text: "Es un comprobante interno que acredita el pago dentro del gimnasio con los datos exactos del momento del registro.",
      },
    },
    {
      id: "caja-movimientos",
      kind: "screen",
      section: "03 · Control y respaldo",
      stepTag: "Paso 12",
      title: "Revisar movimientos de tu caja",
      lead: "A lo largo del día podés verificar todos los ingresos y egresos registrados dentro de tu turno abierto.",
      image: "/images/manual/caja/12-caja-movimientos.jpg",
      imageAlt: "Listado de movimientos de caja filtrable por ingresos y egresos",
      caption: "Ruta /es/panel/caja · Ejemplo: C$650 + C$210 + C$60 + C$25 = C$945.",
      imagePosition: "top",
      steps: [
        {
          title: "Filtrá por tipo de movimiento",
          detail:
            "Alterná entre Todos, Ingresos y Egresos para revisar cobros específicos o ubicar un comprobante rápido.",
        },
        {
          title: "Registrá egresos solo si están permitidos",
          detail:
            "Si administración activó el permiso de gastos, podés anotar salidas menores (por ejemplo, limpieza o cambio) con concepto claro.",
        },
        {
          title: "Si detectás un error",
          detail:
            "Nunca hagas un cobro negativo para compensar. Anotá el folio del comprobante y reportalo a administración.",
        },
      ],
      callout: {
        tone: "warn",
        label: "Dinero fuera de gaveta",
        text: "Todo movimiento de efectivo debe reflejarse en pantalla. Si entregás dinero a administración durante el turno, pedí que quede registrado.",
      },
    },
    {
      id: "contingencia",
      kind: "screen",
      section: "03 · Control y respaldo",
      stepTag: "Caso especial",
      title: "Libreta de contingencia (sin internet)",
      lead: "Si se cae la conexión, no detengas la atención: anotá aquí cada cobro y entrada hasta que regrese la red.",
      image: "/images/manual/caja/13-contingencia.jpg",
      imageAlt: "Libreta de contingencia para anotar cobros y entradas cuando no hay internet",
      caption: "Ruta /es/panel/contingencia · Los apuntes se guardan en este navegador.",
      imagePosition: "top",
      steps: [
        {
          title: "Registrá cada evento al instante",
          detail:
            "Guardá nombre, tipo (cobro o entrada), plan o producto y monto exacto recibido mientras vuelve el servicio.",
        },
        {
          title: "No borres el historial del navegador",
          detail:
            "Estos apuntes viven de forma temporal en la computadora o teléfono donde los escribiste; todavía no están en la caja real.",
        },
        {
          title: "Pasalos al sistema al reconectar",
          detail:
            "Apenas vuelva el internet, registrá uno por uno en Ventas o Clientes y marcalos como pasados antes de cerrar tu turno.",
        },
      ],
      callout: {
        tone: "warn",
        label: "Importante",
        text: "La libreta de contingencia no suma a tu caja ni activa vigencias automáticamente. Nunca cierres turno dejando apuntes pendientes.",
      },
    },
    {
      id: "caja-turno",
      kind: "screen",
      section: "04 · Arqueo y cierre",
      stepTag: "Paso 13",
      title: "Arqueo y cierre de turno",
      lead: "Al terminar tu jornada, contá todo el efectivo físico de la gaveta, escribí el total contado y cerrá tu turno.",
      image: "/images/manual/caja/14-caja-turno.jpg",
      imageAlt: "Panel de turno de caja con resumen y campo para ingresar el efectivo contado",
      caption: "Ejemplo: C$1,000 fondo + C$945 cobrados = C$1,945 en efectivo contado.",
      imagePosition: "top",
      steps: [
        {
          title: "Contá antes de escribir",
          detail:
            "Separá billetes por denominación y sumá el total (incluyendo el fondo inicial que recibiste al abrir).",
        },
        {
          title: "Escribí el monto exacto contado",
          detail:
            "El campo va vacío a propósito: no tiene botón para copiar lo esperado. Así se detecta de inmediato si cuadra, falta o sobra.",
        },
        {
          title: "Justificá y cerrá el turno",
          detail:
            "Si hay diferencia, explicá el motivo en las notas. Al cerrar, tu caja queda pendiente de aprobación para pasar a Caja fuerte.",
        },
      ],
      callout: {
        tone: "brand",
        label: "Último paso al retirarte",
        text: "Una vez confirmado el cierre, cerrá tu sesión desde el menú lateral antes de dejar el equipo.",
      },
    },
    {
      id: "referencia-rapida",
      kind: "reference",
      section: "04 · Arqueo y cierre",
      title: "Referencia rápida y dudas frecuentes",
      subtitle:
        "Guía de bolsillo para consultar en cualquier momento del turno.",
      refHeading: "Tarifas oficiales de referencia",
      refFootnote:
        "Las tarifas y planes activos se gestionan desde administración y el sistema siempre aplica el precio vigente al cobrar.",
      rows: [
        { label: "Pase del día", value: "C$60", note: "1 día · disponible sin ficha" },
        { label: "Gimnasio semanal", value: "C$210", note: "7 días · requiere ficha" },
        { label: "Gimnasio quincenal", value: "C$340", note: "15 días · requiere ficha" },
        { label: "Gimnasio mensual", value: "C$650", note: "1 mes · requiere ficha" },
        { label: "Boxeo", value: "C$734", note: "Vigencia separada de gimnasio" },
        { label: "Cierre por inactividad", value: "15 min", note: "Protección automática" },
      ],
      faqHeading: "Qué hacer si…",
      faqs: [
        {
          question: "¿Pulsé confirmar dos veces en un cobro?",
          answer:
            "El sistema protege contra cobros repetidos al instante. Verificá en Caja → Movimientos antes de volver a intentarlo.",
        },
        {
          question: "¿Me equivoqué de plan o de cliente al cobrar?",
          answer:
            "No cobres de nuevo para compensar ni intentes borrarlo. Anotá el folio del comprobante y avisá a administración.",
        },
        {
          question: "¿El cliente dice que pagó pero su plan sale vencido?",
          answer:
            "Revisá si pagó en efectivo durante un corte de red (Contingencia) o si hizo un pedido en línea aún pendiente de verificar.",
        },
        {
          question: "¿Dónde abro este manual mientras trabajo?",
          answer:
            "En el menú lateral entrá a Ayuda (en celular: botón de menú arriba a la izquierda → Ayuda). También podés descargar la presentación.",
        },
      ],
      closing:
        "Strong Fitness Gym · Managua — Ante cualquier duda fuera de esta guía, consultá con administración antes de confirmar un cobro.",
    },
  ],
};
