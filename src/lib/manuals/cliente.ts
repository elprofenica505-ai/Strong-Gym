import type { ManualDeck } from "./types.ts";

/**
 * Manual de usuario del rol Cliente (12 diapositivas).
 * Fuente única de verdad para `/mi-cuenta/ayuda` (y pestaña de administración)
 * y para generar `docs/MANUAL-CLIENTE.pptx`. Todos los nombres, fechas y
 * métricas mostradas son ficticios.
 */
export const CLIENTE_MANUAL: ManualDeck = {
  role: "cliente",
  title: "Manual de usuario · Cliente",
  shortTitle: "Manual de cliente",
  description:
    "Guía paso a paso para crear tu cuenta, usar tu carnet QR, revisar tu plan, reservar clases, explorar ejercicios, seguir tu progreso y comprar en la tienda.",
  version: "1.1",
  updatedAt: "2026-12-18",
  pptxFilename: "MANUAL-CLIENTE.pptx",
  slides: [
    {
      id: "cli-portada",
      kind: "cover",
      kicker: "Strong Fitness Gym · Área de socio",
      title: "Manual de usuario",
      accent: "Cliente",
      subtitle:
        "Todo lo que necesitás para aprovechar tu cuenta: ingresar con tu carnet digital, revisar tu plan, reservar clases, entrenar con la biblioteca de ejercicios y seguir tus avances.",
      meta: [
        { label: "Rol", value: "Socio / Cliente" },
        { label: "Acceso", value: "Mi cuenta" },
        { label: "Horario", value: "Managua (CST)" },
        { label: "Extensión", value: "12 diapositivas" },
      ],
      audience:
        "Ejemplo ilustrativo con datos ficticios: socia Valeria Mendoza · #104 · Plan Gimnasio mensual.",
    },
    {
      id: "cli-resumen",
      kind: "overview",
      section: "Panorama general",
      title: "Tu espacio en cuatro pasos",
      subtitle:
        "Desde Mi cuenta controlás tu entrenamiento diario en el celular o computadora, sin depender de papeles.",
      phases: [
        {
          number: "01",
          title: "Acceso y carnet",
          summary:
            "Creá tu cuenta, ingresá con tu correo y llevá siempre a mano tu carnet digital con código QR.",
          slides: "Diapositivas 3 a 5",
        },
        {
          number: "02",
          title: "Plan y clases",
          summary:
            "Consultá el estado de tu membresía, mirá los horarios de la semana y reservá tu cupo.",
          slides: "Diapositivas 6 y 7",
        },
        {
          number: "03",
          title: "Entrenamiento y avance",
          summary:
            "Seguí la rutina asignada, registrá tus entrenamientos y revisá tu historial, medidas, asistencia y nutrición.",
          slides: "Diapositivas 8 a 10",
        },
        {
          number: "04",
          title: "Tienda y soporte",
          summary:
            "Pedí productos en línea, consultá con el asistente ARM y volvé a este manual cuando querás.",
          slides: "Diapositivas 11 y 12",
        },
      ],
      rules: [
        {
          title: "Cuenta personal",
          detail:
            "Tu correo, contraseña y carnet QR son solo para vos. No los prestés a otra persona al entrar al gimnasio.",
        },
        {
          title: "Vinculación con recepción",
          detail:
            "Si ya pagás en el gimnasio y aún no ves tu carnet o plan, pedí en recepción que vinculen tu ficha.",
        },
        {
          title: "Cuentas de menores de 18",
          detail:
            "El carnet, reservas, progreso, asistencia y calculadora nutricional están habilitados solo para mayores de 18 años.",
        },
        {
          title: "Privacidad de tus datos",
          detail:
            "Solo ves tu propia información. Los entrenadores asignados tampoco ven tu teléfono, correo ni pagos.",
        },
      ],
    },
    {
      id: "cli-registro",
      kind: "screen",
      section: "01 · Acceso y carnet",
      stepTag: "Paso 1",
      title: "Crear cuenta o iniciar sesión",
      lead: "Registrate con tu correo para acceder a tu espacio de socio, o entrá directo si ya tenés cuenta.",
      image: "/images/manual/cliente/01-registro.jpg",
      imageAlt: "Pantalla de registro de cuenta en Strong Fitness Gym",
      caption: "Ruta /es/registro · Si ya tenés cuenta usá /es/ingresar.",
      imagePosition: "center",
      steps: [
        {
          title: "Completá tus datos reales",
          detail:
            "Usá tu nombre completo y el mismo correo que diste en recepción para facilitar que vinculen tu ficha.",
        },
        {
          title: "Elegí una contraseña segura",
          detail:
            "Mínimo 8 caracteres, propia para Strong Gym (no la de tu correo). Si la olvidás, pedí recuperación.",
        },
        {
          title: "Entrá desde /es/ingresar",
          detail:
            "Confirmá tu correo desde Gmail o cualquier navegador (revisá Spam). No necesitás app autenticadora.",
        },
      ],
      callout: {
        tone: "info",
        label: "¿No te llegó el correo?",
        text: "Los enlaces de confirmación y recuperación duran 24 h. Si no llegó, tocá «Reenviar correo de confirmación».",
      },
    },
    {
      id: "cli-inicio",
      kind: "screen",
      section: "01 · Acceso y carnet",
      stepTag: "Paso 2",
      title: "Tu inicio en Mi cuenta",
      lead: "Al entrar encontrás una barra rápida para saltar directo a cada sección sin hacer desplazamientos largos.",
      image: "/images/manual/cliente/02-mi-cuenta-inicio.jpg",
      imageAlt: "Cabecera de Mi cuenta con barra de accesos rápidos y menú lateral",
      caption: "Ruta /es/mi-cuenta · Menú lateral izquierdo y accesos rápidos superiores.",
      imagePosition: "top",
      steps: [
        {
          title: "Usá la barra de accesos rápidos",
          detail:
            "Saltá directo a Carnet, Mi plan, Clases, Entrenamiento, Progreso, Nutrición o abrí Ayuda.",
        },
        {
          title: "Explorá el menú lateral",
          detail:
            "Desde ahí cambiás entre el inicio del sitio, horarios, planes, tienda, Mi cuenta y tu manual de Ayuda.",
        },
        {
          title: "Instalala como app",
          detail:
            "Podés agregar Strong Fitness Gym a la pantalla de inicio de tu celular para entrar en un toque.",
        },
      ],
      callout: {
        tone: "brand",
        label: "Todo en un solo lugar",
        text: "Cada bloque carga de forma independiente: si un dato tarda un segundo, el resto de tu cuenta sigue disponible.",
      },
    },
    {
      id: "cli-carnet",
      kind: "screen",
      section: "01 · Acceso y carnet",
      stepTag: "Paso 3",
      title: "Tu carnet digital Strong",
      lead: "Mostrá tu código QR al llegar a recepción para que registren tu entrada en segundos.",
      image: "/images/manual/cliente/03-carnet-qr.jpg",
      imageAlt: "Carnet digital del socio con código QR y número de cliente",
      caption: "Sección #carnet · Código QR único vinculado a tu número de socio.",
      imagePosition: "top",
      steps: [
        {
          title: "Presentá el QR en caja",
          detail:
            "Subí un poco el brillo de tu pantalla al pasar por recepción para que el lector lo escaneé al instante.",
        },
        {
          title: "Agregá tu foto (opcional)",
          detail:
            "Podés elegir una foto para personalizar tu carnet o descargarlo como imagen para tenerlo sin conexión.",
        },
        {
          title: "Si no aparece tu carnet",
          detail:
            "Da tu nombre en recepción para registro manual y pedí que vinculen tu ficha a tu cuenta web.",
        },
      ],
      callout: {
        tone: "info",
        label: "Consejo rápido",
        text: "Guardá una captura de tu carnet en favoritos por si algún día llegás sin datos móviles.",
      },
    },
    {
      id: "cli-plan-reservas",
      kind: "screen",
      section: "02 · Plan y clases",
      stepTag: "Paso 4",
      title: "Ver tu plan actual y reservas",
      lead: "Revisá qué plan tenés asignado, los planes disponibles del gimnasio y tus próximas clases reservadas.",
      image: "/images/manual/cliente/04-plan-reservas.jpg",
      imageAlt: "Resumen de cuenta mostrando el plan actual y listado de reservas",
      caption: "Secciones #plan-actual y #reservas · Estado de membresía y cupos.",
      imagePosition: "top",
      steps: [
        {
          title: "Confirmá tu plan vigente",
          detail:
            "El sistema muestra el plan oficial asignado a tu ficha (por ejemplo, Gimnasio mensual).",
        },
        {
          title: "Revisá tus reservas",
          detail:
            "Consultá fecha, hora, disciplina y sala de cada clase donde ya tenés tu lugar apartado.",
        },
        {
          title: "Cancelá si no vas a asistir",
          detail:
            "Si te surge un imprevisto, cancelá tu reserva a tiempo para liberar el cupo a otro socio.",
        },
      ],
      callout: {
        tone: "brand",
        label: "Renovaciones",
        text: "Podés renovar tu membresía directamente en caja o consultar las tarifas publicadas desde la sección de Planes.",
      },
    },
    {
      id: "cli-horarios",
      kind: "screen",
      section: "02 · Plan y clases",
      stepTag: "Paso 5",
      title: "Consultar horarios y reservar",
      lead: "Mirá las sesiones programadas de la semana, verificá cuántos cupos quedan y reservá tu espacio.",
      image: "/images/manual/cliente/05-horarios.jpg",
      imageAlt: "Tablero semanal de horarios y clases con cupos disponibles",
      caption: "Ruta /es/horarios · Cambiá de semana o filtrá por día y disciplina.",
      imagePosition: "top",
      steps: [
        {
          title: "Elegí la semana y el día",
          detail:
            "Navegá entre los días de la semana para ver las clases activas, el horario y el entrenador asignado.",
        },
        {
          title: "Verificá los cupos libres",
          detail:
            "Cada tarjeta indica cuántas plazas siguen disponibles y la sala donde se imparte la sesión.",
        },
        {
          title: "Pulsá Reservar",
          detail:
            "Tu cupo queda confirmado al instante y aparece automáticamente en el bloque Clases de Mi cuenta.",
        },
      ],
      callout: {
        tone: "info",
        label: "Requisitos",
        text: "Para reservar necesitás haber iniciado sesión con tu cuenta de socio y contar con plan activo para esa disciplina.",
      },
    },
    {
      id: "cli-ejercicios",
      kind: "screen",
      section: "03 · Entrenamiento y avance",
      stepTag: "Paso 6",
      title: "Biblioteca y mi entrenamiento",
      lead: "Consultá tu rutina por días, registrá lo que hiciste y aprendé la técnica de cada ejercicio.",
      image: "/images/manual/cliente/06-ejercicios.jpg",
      imageAlt: "Biblioteca interactiva de ejercicios con filtros por músculo y equipo",
      caption: "Biblioteca /es/mi-cuenta/ejercicios · Rutinas y seguimiento /es/mi-cuenta/ejercicios/rutina.",
      imagePosition: "top",
      steps: [
        {
          title: "Filtrá según tu entrenamiento",
          detail:
            "Buscá por grupo muscular, dificultad, categoría o el equipo disponible en el gimnasio.",
        },
        {
          title: "Abrí la ficha del ejercicio",
          detail:
            "Tocá cualquier tarjeta para ver pasos de ejecución, músculos trabajados y consejos de técnica.",
        },
        {
          title: "Guardá tus ejercicios favoritos",
          detail:
            "Agregá ejercicios con series, repeticiones y descanso a tu lista personal. Se mantiene separada de la rutina oficial asignada por tu entrenador.",
        },
        {
          title: "Registrá cada entrenamiento",
          detail:
            "En Mi entrenamiento elegí el día que vas a hacer, marcá las series realizadas y guardá repeticiones, peso y duración. Luego podés revisar tu historial y la constancia de los últimos 7 días; el registro no cambia la rutina que te asignaron.",
        },
      ],
      callout: {
        tone: "info",
        label: "Orientación presencial",
        text: "Si tenés dudas con la postura o el peso en una máquina nueva, pedí siempre apoyo al entrenador en piso.",
      },
    },
    {
      id: "cli-progreso",
      kind: "screen",
      section: "03 · Entrenamiento y avance",
      stepTag: "Paso 7",
      title: "Tu progreso y asistencia",
      lead: "Seguí la evolución de tu peso, medidas, meta personal y la constancia de tus visitas al gimnasio.",
      image: "/images/manual/cliente/07-progreso-asistencia.jpg",
      imageAlt: "Sección de progreso personal con medidas, meta y tabla de asistencia",
      caption: "Sección #progreso y Mi asistencia · Datos actualizados por tu equipo.",
      imagePosition: "top",
      steps: [
        {
          title: "Revisá tu meta y medidas",
          detail:
            "Consultá tu historial de peso, medidas corporales y qué tan cerca estás del objetivo acordado.",
        },
        {
          title: "Consultá tu rutina asignada",
          detail:
            "Si tu entrenador te registró una rutina personalizada, aparecerá organizada por día.",
        },
        {
          title: "Medí tu constancia",
          detail:
            "La tabla de asistencia muestra tus visitas de los últimos 30 días, por semana y por mes.",
        },
      ],
      callout: {
        tone: "brand",
        label: "¿No ves tu última visita?",
        text: "Recordá siempre marcar tu entrada en recepción (con QR o por nombre) cada vez que vengás a entrenar.",
      },
    },
    {
      id: "cli-nutricion",
      kind: "screen",
      section: "03 · Entrenamiento y avance",
      stepTag: "Paso 8",
      title: "Calculadora nutricional",
      lead: "Estimá tus requerimientos diarios de energía y macros como referencia para apoyar tu entrenamiento.",
      image: "/images/manual/cliente/08-nutricion.jpg",
      imageAlt: "Calculadora de plan nutricional dentro de Mi cuenta",
      caption: "Sección #nutricion · Herramienta de referencia personal.",
      imagePosition: "top",
      steps: [
        {
          title: "Ingresá tus datos",
          detail:
            "Completá edad, estatura, peso, nivel de actividad y objetivo (bajar, mantener o ganar masa).",
        },
        {
          title: "Revisá el resultado estimado",
          detail:
            "La calculadora muestra un punto de partida orientativo para tu alimentación diaria.",
        },
        {
          title: "Ajustá con el equipo",
          detail:
            "Los resultados están sujetos a revisión del equipo o de un profesional de nutrición cuando corresponda.",
        },
      ],
      callout: {
        tone: "info",
        label: "Uso orientativo",
        text: "Esta calculadora no sustituye una evaluación médica ni un plan clínico si tenés alguna condición de salud.",
      },
    },
    {
      id: "cli-tienda",
      kind: "screen",
      section: "04 · Tienda y soporte",
      stepTag: "Paso 9",
      title: "Tienda en línea y carrito",
      lead: "Explorá productos disponibles en el gimnasio, agregalos al carrito y enviá tu pedido para verificación.",
      image: "/images/manual/cliente/09-tienda.jpg",
      imageAlt: "Tienda en línea de Strong Fitness Gym con catálogo de productos",
      caption: "Ruta /es/tienda · Los precios y existencias se confirman al enviar el pedido.",
      imagePosition: "top",
      steps: [
        {
          title: "Explorá las categorías",
          detail:
            "Revisá bebidas, suplementos, equipamiento o ropa deportiva publicados con disponibilidad activa.",
        },
        {
          title: "Agregá al carrito y enviá",
          detail:
            "Desde /es/carrito confirmás tus artículos y completás el pedido para que recepción lo verifique.",
        },
        {
          title: "Consultá con ARM si tenés dudas",
          detail:
            "El asistente del sitio responde preguntas rápidas sobre horarios, planes, ubicación y productos.",
        },
      ],
      callout: {
        tone: "brand",
        label: "Confirmación del pedido",
        text: "Tu pedido queda listo una vez que recepción verifica el pago y el stock disponible.",
      },
    },
    {
      id: "cli-referencia",
      kind: "reference",
      section: "04 · Tienda y soporte",
      title: "Referencia rápida y dudas frecuentes",
      subtitle: "Accesos útiles y respuestas a las consultas más comunes.",
      refHeading: "Accesos principales",
      refFootnote:
        "Las opciones de carnet, reservas, progreso, asistencia y nutrición requieren cuenta de socio mayor de 18 años.",
      rows: [
        { label: "Mi cuenta", value: "/mi-cuenta", note: "Carnet, plan, progreso y nutrición" },
        { label: "Horarios y clases", value: "/horarios", note: "Ver cupos y reservar" },
        { label: "Mi entrenamiento", value: "/mi-cuenta/ejercicios/rutina", note: "Rutina por días, registrar sesiones e historial" },
        { label: "Biblioteca", value: "/mi-cuenta/ejercicios", note: "Buscar ejercicios y guardar favoritos" },
        { label: "Tienda en línea", value: "/tienda", note: "Catálogo y pedidos" },
        { label: "Este manual", value: "/mi-cuenta/ayuda", note: "Ver en línea o descargar .pptx" },
        { label: "Recuperar clave", value: "/recuperar", note: "Restablecer contraseña por correo" },
      ],
      faqHeading: "Preguntas frecuentes",
      faqs: [
        {
          question: "¿Por qué no me aparece mi carnet QR o mi plan?",
          answer:
            "Tu cuenta web todavía no está vinculada a tu ficha del gimnasio. Pedile al personal de recepción que la enlace con tu correo.",
        },
        {
          question: "¿Qué pasa si soy menor de 18 años?",
          answer:
            "Tu cuenta queda activa, pero por política del gimnasio el carnet, reservas, progreso, asistencia y calculadora permanecen bloqueados. Consultá en recepción.",
        },
        {
          question: "¿Puedo descargar este manual?",
          answer:
            "Sí. Desde /mi-cuenta/ayuda pulsá el botón rojo «Descargar .pptx» en la parte superior del visor.",
        },
        {
          question: "¿Cómo instalo la app en mi celular?",
          answer:
            "Abrí el sitio en Chrome (Android) o Safari (iPhone), tocá el menú del navegador y elegí «Agregar a pantalla de inicio».",
        },
      ],
      closing:
        "Strong Fitness Gym · Managua — Si necesitás ayuda adicional con tu cuenta o plan, escribinos o acercate a recepción.",
    },
  ],
};
