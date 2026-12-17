import type { ManualDeck } from "./types.ts";

/**
 * Manual operativo del rol Entrenador (8 diapositivas).
 * Fuente única de verdad para `/panel/ayuda` (rol `trainer` y administración)
 * y para generar `docs/MANUAL-ENTRENADOR.pptx`. Datos 100% ficticios.
 */
export const ENTRENADOR_MANUAL: ManualDeck = {
  role: "entrenador",
  title: "Manual de operación · Entrenador",
  shortTitle: "Manual de entrenador",
  description:
    "Guía práctica para iniciar sesión con verificación en dos pasos, revisar tus clientes asignados, solicitar acceso y dar seguimiento a su progreso.",
  version: "1.0",
  updatedAt: "2026-12-17",
  pptxFilename: "MANUAL-ENTRENADOR.pptx",
  slides: [
    {
      id: "ent-portada",
      kind: "cover",
      kicker: "Strong Fitness Gym · Guía oficial del equipo técnico",
      title: "Manual de operación",
      accent: "Entrenador",
      subtitle:
        "Todo lo necesario para acompañar a tus clientes asignados: acceso seguro con código temporal, control de asistencia, filtros de seguimiento y fichas de progreso.",
      meta: [
        { label: "Rol", value: "Entrenador" },
        { label: "Módulo", value: "Mis clientes" },
        { label: "Seguridad", value: "MFA obligatorio" },
        { label: "Extensión", value: "8 diapositivas" },
      ],
      audience:
        "Ejemplo ilustrativo con datos ficticios: entrenador Andrés Castillo · 4 clientes asignados.",
    },
    {
      id: "ent-resumen",
      kind: "overview",
      section: "Panorama general",
      title: "Tu flujo en el panel",
      subtitle:
        "Tu espacio está enfocado en el entrenamiento y la privacidad: solo ves a los clientes aprobados por administración.",
      phases: [
        {
          number: "01",
          title: "Acceso seguro",
          summary:
            "Ingresá con tu correo, contraseña y el código de 6 dígitos de tu app autenticadora.",
          slides: "Diapositiva 3",
        },
        {
          number: "02",
          title: "Mis clientes",
          summary:
            "Revisá tus clientes asignados, quién vino hoy y el promedio de visitas de los últimos 30 días.",
          slides: "Diapositiva 4",
        },
        {
          number: "03",
          title: "Filtros y pedidos",
          summary:
            "Detectá rápido quién necesita seguimiento y solicitá acceso a un cliente si está habilitado.",
          slides: "Diapositivas 5 y 6",
        },
        {
          number: "04",
          title: "Progreso y rutina",
          summary:
            "Abrí la ficha de cada cliente para revisar asistencia, medidas, meta y rutina.",
          slides: "Diapositivas 7 y 8",
        },
      ],
      rules: [
        {
          title: "Verificación en dos pasos obligatoria",
          detail:
            "Sin el código temporal (MFA) activo no se abre el panel de entrenadores. Nunca compartas tu cuenta.",
        },
        {
          title: "Privacidad protegida",
          detail:
            "Por diseño, el sistema no muestra teléfonos, correos, notas privadas ni información de pagos o deudas.",
        },
        {
          title: "Solo clientes aprobados",
          detail:
            "Únicamente ves los socios asignados a tu nombre por administración. Las aprobaciones se reflejan al volver a la pantalla.",
        },
        {
          title: "Cerrá sesión al terminar",
          detail:
            "Si abrís tu panel desde un equipo compartido del gimnasio, salí de tu sesión antes de retirarte.",
        },
      ],
    },
    {
      id: "ent-mfa",
      kind: "screen",
      section: "01 · Acceso seguro",
      stepTag: "Paso 1",
      title: "Verificación en dos pasos (MFA)",
      lead: "Al entrar por primera vez o en una sesión nueva, el sistema te pide confirmar un código de tu app autenticadora.",
      image: "/images/manual/entrenador/01-ingreso-mfa.jpg",
      imageAlt: "Pantalla de verificación en dos pasos para cuentas del personal",
      caption: "Al confirmar tu código se habilita el botón «Ir a Mis clientes».",
      imagePosition: "top",
      steps: [
        {
          title: "Iniciá sesión normalmente",
          detail:
            "Entrá en /es/ingresar con el correo y contraseña asignados por administración.",
        },
        {
          title: "Ingresá el código de 6 dígitos",
          detail:
            "Abrí tu app autenticadora (por ejemplo Google Authenticator) y escribí el código vigente.",
        },
        {
          title: "Entrá a Mis clientes",
          detail:
            "Como tu cuenta es de personal, no tiene carnet ni reservas; el sistema te dirige directo a /es/panel/entrenador.",
        },
      ],
      callout: {
        tone: "info",
        label: "¿Cambiaste de celular?",
        text: "Si perdiste acceso a tu app autenticadora, pedile a administración que reinicie tu verificación en dos pasos.",
      },
    },
    {
      id: "ent-lista",
      kind: "screen",
      section: "02 · Mis clientes",
      stepTag: "Paso 2",
      title: "Tu lista de clientes asignados",
      lead: "En un vistazo ves cuántos clientes tenés a cargo, cuántos entrenaron hoy y su ritmo de visitas.",
      image: "/images/manual/entrenador/02-mis-clientes.jpg",
      imageAlt: "Panel del entrenador con métricas y tarjetas de clientes asignados",
      caption: "Ruta /es/panel/entrenador · Menú lateral con Mis clientes y Ayuda.",
      imagePosition: "top",
      steps: [
        {
          title: "Revisá el resumen superior",
          detail:
            "Muestra total de clientes asignados, asistencia de hoy, promedio en 30 días y quién requiere seguimiento.",
        },
        {
          title: "Buscá rápido por nombre",
          detail:
            "Escribí parte del nombre en el buscador para encontrar la tarjeta sin recorrer toda la lista.",
        },
        {
          title: "Actualización automática",
          detail:
            "Al volver a la pestaña, el panel se refresca solo para mostrar nuevas asignaciones; también tenés botón de actualizar.",
        },
      ],
      callout: {
        tone: "brand",
        label: "Datos visibles",
        text: "Por seguridad, cada tarjeta muestra solo nombre, asistencia de hoy y visitas de los últimos 30 días.",
      },
    },
    {
      id: "ent-filtros",
      kind: "screen",
      section: "03 · Filtros y pedidos",
      stepTag: "Paso 3",
      title: "Filtrar por asistencia y seguimiento",
      lead: "Identificá rápido quién vino hoy y quién lleva 30 días sin registrar una visita para darle seguimiento.",
      image: "/images/manual/entrenador/03-filtros-seguimiento.jpg",
      imageAlt: "Lista de clientes filtrada para mostrar clientes en seguimiento",
      caption: "Filtros rápidos: Todos, Hoy y Seguimiento (0 visitas en 30 días).",
      imagePosition: "top",
      steps: [
        {
          title: "Filtro «Hoy»",
          detail:
            "Muestra únicamente a los clientes tuyos cuya entrada ya fue marcada hoy en recepción.",
        },
        {
          title: "Filtro «Seguimiento»",
          detail:
            "Resalta a quienes tienen cero visitas en los últimos 30 días para que podás coordinar seguimiento con el gimnasio.",
        },
        {
          title: "Volvé a «Todos»",
          detail:
            "Cambiá de nuevo para ver tu lista completa ordenada alfabéticamente.",
        },
      ],
      callout: {
        tone: "info",
        label: "Registro de entradas",
        text: "Las entradas las marca recepción (caja) al llegar el cliente. Si un socio no aparece como «Hoy», pedile que pase a marcar.",
      },
    },
    {
      id: "ent-pedir-acceso",
      kind: "screen",
      section: "03 · Filtros y pedidos",
      stepTag: "Paso 4",
      title: "Solicitar acceso a un cliente",
      lead: "Cuando administración habilita la búsqueda, podés localizar a un socio por nombre y pedir su asignación.",
      image: "/images/manual/entrenador/04-pedir-acceso.jpg",
      imageAlt: "Sección para buscar un cliente por nombre y enviar solicitud de acceso",
      caption: "Toda solicitud queda pendiente hasta que administración la aprueba.",
      imagePosition: "top",
      steps: [
        {
          title: "Escribí el nombre del cliente",
          detail:
            "La búsqueda solo muestra el nombre y el estado de tu solicitud (sin datos de contacto).",
        },
        {
          title: "Enviá el pedido",
          detail:
            "Pulsá solicitar acceso. El estado cambia a «Pedido enviado. Espera la aprobación del administrador».",
        },
        {
          title: "Esperá la confirmación",
          detail:
            "Cuando administración apruebe el pedido, el cliente aparecerá automáticamente en tu lista de Mis clientes.",
        },
      ],
      callout: {
        tone: "brand",
        label: "¿No ves el buscador de pedidos?",
        text: "Administración puede encender o apagar esa opción en cualquier momento. Si está apagada, pedí la asignación directa.",
      },
    },
    {
      id: "ent-progreso",
      kind: "screen",
      section: "04 · Progreso y rutina",
      stepTag: "Paso 5",
      title: "Ficha de progreso y asistencia",
      lead: "Tocá un cliente para consultar su historial de visitas, medidas, meta y rutina según los permisos habilitados.",
      image: "/images/manual/entrenador/05-ficha-progreso.jpg",
      imageAlt: "Ficha de progreso del cliente mostrando medidas, meta, rutina y asistencia",
      caption: "Ruta /es/panel/progreso/[id] · Sin información financiera ni de contacto.",
      imagePosition: "top",
      steps: [
        {
          title: "Revisá medidas y meta",
          detail:
            "Consultá peso, estatura de ficha, historial de mediciones y el objetivo vigente del cliente.",
        },
        {
          title: "Gestioná rutina y avance",
          detail:
            "Según lo autorizado por administración para ese cliente, podés registrar medidas, meta o rutina organizada por día.",
        },
        {
          title: "Consultá su tabla de asistencia",
          detail:
            "Revisá sus visitas por día, semana y mes para adaptar la carga de entrenamiento a su constancia real.",
        },
      ],
      callout: {
        tone: "info",
        label: "Volver a tu lista",
        text: "Usá el botón Atrás arriba de la ficha o «Mis clientes» en el menú lateral para cambiar rápido de socio.",
      },
    },
    {
      id: "ent-referencia",
      kind: "reference",
      section: "04 · Progreso y rutina",
      title: "Referencia rápida y dudas frecuentes",
      subtitle: "Qué podés consultar desde tu cuenta y cómo resolver dudas comunes.",
      refHeading: "Alcance de tu rol",
      refFootnote:
        "Las asignaciones y permisos de seguimiento personalizado los controla administración.",
      rows: [
        { label: "Mis clientes asignados", value: "Sí", note: "Solo los aprobados a tu nombre" },
        { label: "Asistencia y visitas", value: "Sí", note: "Hoy, 30 días, semanas y meses" },
        { label: "Progreso y rutina", value: "Sí", note: "Según permiso del cliente" },
        { label: "Solicitar acceso", value: "Según ajuste", note: "Si administración activa la búsqueda" },
        { label: "Teléfonos / correos / notas", value: "No visible", note: "Protegido por privacidad" },
        { label: "Caja, cobros y deudas", value: "No visible", note: "Exclusivo de caja y administración" },
      ],
      faqHeading: "Preguntas frecuentes",
      faqs: [
        {
          question: "¿Por qué no aparece un cliente que ya entreno?",
          answer:
            "Porque aún no está asignado a tu cuenta. Si tenés la búsqueda activa, enviá la solicitud; si no, avisale a administración.",
        },
        {
          question: "¿Cómo sé si un cliente tiene su pago al día?",
          answer:
            "El rol entrenador no muestra pagos ni vencimientos. Consultá directamente en recepción (caja).",
        },
        {
          question: "¿Por qué no puedo editar la rutina de un cliente?",
          answer:
            "Los permisos de entrenamiento personalizado (rutina, meta y medidas) se activan por cliente desde administración.",
        },
        {
          question: "¿Dónde abro este manual?",
          answer:
            "En el menú lateral entrá a Ayuda (/panel/ayuda). Desde ahí también podés descargar la presentación en .pptx.",
        },
      ],
      closing:
        "Strong Fitness Gym · Managua — Para asignaciones de clientes o dudas sobre accesos, coordiná con administración.",
    },
  ],
};
