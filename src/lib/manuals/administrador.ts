import type { ManualDeck } from "./types.ts";

/**
 * Manual de gestión del rol Administrador (15 diapositivas).
 * Fuente única de verdad para `/panel/ayuda` (`admin` y `superadmin`) y para
 * generar `docs/MANUAL-ADMINISTRADOR.pptx`. Todos los datos mostrados son
 * ficticios.
 */
export const ADMINISTRADOR_MANUAL: ManualDeck = {
  role: "administrador",
  title: "Manual de gestión · Administrador",
  shortTitle: "Manual de administrador",
  description:
    "Guía completa para supervisar el gimnasio, revisar finanzas, aprobar cierres de caja, configurar roles y permisos, gestionar tarifas, disciplinas, entrenadores y operación.",
  version: "1.0",
  updatedAt: "2026-12-17",
  pptxFilename: "MANUAL-ADMINISTRADOR.pptx",
  slides: [
    {
      id: "adm-portada",
      kind: "cover",
      kicker: "Strong Fitness Gym · Guía oficial de dirección",
      title: "Manual de gestión",
      accent: "Administrador",
      subtitle:
        "Control total del gimnasio en un solo panel: supervise ingresos, apruebe arqueos de caja, defina qué puede ver cada cajero o entrenador, actualice tarifas y revise la operación diaria.",
      meta: [
        { label: "Rol", value: "Admin / Superadmin" },
        { label: "Seguridad", value: "MFA obligatorio" },
        { label: "Moneda base", value: "Córdobas (C$)" },
        { label: "Extensión", value: "15 diapositivas" },
      ],
      audience:
        "Ejemplo ilustrativo con datos ficticios: administradora Elena Vargas · Cierre pendiente de Sofía López.",
    },
    {
      id: "adm-resumen",
      kind: "overview",
      section: "Panorama general",
      title: "Mapa de control del gimnasio",
      subtitle:
        "Tu panel reúne la operación diaria y la configuración sin mezclar los permisos que ven caja, entrenadores o clientes.",
      phases: [
        {
          number: "01",
          title: "Resumen y finanzas",
          summary:
            "Leé el pulso del día, ingresos, egresos, neto y estado actual de las cuentas.",
          slides: "Diapositivas 3 y 4",
        },
        {
          number: "02",
          title: "Cierres y reportes",
          summary:
            "Aprobá turnos cerrados hacia Caja fuerte, revisá diferencias y exportá reportes.",
          slides: "Diapositivas 5 a 7",
        },
        {
          number: "03",
          title: "Equipo y permisos",
          summary:
            "Asigná roles, controlá los 7 permisos de caja y aprobá clientes para entrenadores.",
          slides: "Diapositivas 8 y 9",
        },
        {
          number: "04",
          title: "Catálogos y operación",
          summary:
            "Actualizá tarifas, disciplinas, horarios, pedidos online, ARM y manuales del equipo.",
          slides: "Diapositivas 10 a 15",
        },
      ],
      rules: [
        {
          title: "Aprobación obligatoria de cierres",
          detail:
            "Cuando caja cierra turno, el dinero no pasa a Caja fuerte hasta que revisás el arqueo y lo aprobás.",
        },
        {
          title: "Permisos mínimos por rol",
          detail:
            "Usá los 7 interruptores de caja para ocultar saldos, gráficos o anulaciones cuando no hagan falta.",
        },
        {
          title: "Trazabilidad completa",
          detail:
            "Cambios de roles, tarifas, disciplinas y movimientos dejan registro de quién los hizo y cuándo.",
        },
        {
          title: "Respaldo y seguridad",
          detail:
            "Mantené activo tu MFA y nunca recuperes datos con scripts de carga inicial; usá siempre un respaldo verificado.",
        },
      ],
    },
    {
      id: "adm-inicio",
      kind: "screen",
      section: "01 · Resumen y finanzas",
      stepTag: "Paso 1",
      title: "Resumen del gimnasio",
      lead: "Tu pantalla principal reúne los indicadores clave del día y accesos directos a todos los módulos del panel.",
      image: "/images/manual/administrador/01-inicio-admin.jpg",
      imageAlt: "Panel de inicio del administrador con resumen de módulos e indicadores",
      caption: "Ruta /es/panel · A diferencia de caja, administración ve la vista global.",
      imagePosition: "top",
      steps: [
        {
          title: "Supervisá el pulso diario",
          detail:
            "Revisá ingresos del día, si hay turno de caja abierto, reservas, asistencia y actividad digital.",
        },
        {
          title: "Usá el menú lateral completo",
          detail:
            "Tenés acceso a Atención (Inicio, Clientes, Ventas, Caja), Control (Finanzas, Clases, Inventario), Equipo y Ayuda.",
        },
        {
          title: "Atajo de búsqueda",
          detail:
            "Usá la barra de búsqueda del encabezado para saltar rápido a cualquier módulo o cliente.",
        },
      ],
      callout: {
        tone: "info",
        label: "Sin bloqueo de turno",
        text: "Administración puede entrar a supervisar el panel en cualquier momento aunque no haya un turno de caja abierto.",
      },
    },
    {
      id: "adm-finanzas",
      kind: "screen",
      section: "01 · Resumen y finanzas",
      stepTag: "Paso 2",
      title: "Módulo de Finanzas",
      lead: "Visualizá ingresos, egresos, neto y gráficos de evolución junto con los accesos a cuentas y reportes.",
      image: "/images/manual/administrador/02-finanzas.jpg",
      imageAlt: "Módulo de Finanzas con KPIs, barras diarias y accesos a subsecciones",
      caption: "Ruta /es/panel/finanzas · Consolidado en córdobas (NIO).",
      imagePosition: "top",
      steps: [
        {
          title: "Leé los indicadores principales",
          detail:
            "Compará lo cobrado y gastado hoy frente al acumulado del mes y el saldo pendiente por cobrar.",
        },
        {
          title: "Analizá la tendencia",
          detail:
            "Las barras muestran el comportamiento diario y mensual para detectar picos de renovación o caídas.",
        },
        {
          title: "Entrá a las subsecciones",
          detail:
            "Accedé a Cuentas por cobrar, Gastos, Dinero (cuentas y métodos) y Reportes.",
        },
      ],
      callout: {
        tone: "brand",
        label: "Visibilidad separada",
        text: "Los cajeros solo ven las subsecciones de Finanzas que vos activés manualmente en Personal y roles.",
      },
    },
    {
      id: "adm-aprobar-cierre",
      kind: "screen",
      section: "02 · Cierres y reportes",
      stepTag: "Paso 3",
      title: "Revisar y aprobar cierres de caja",
      lead: "Cada vez que un cajero cierra turno, su arqueo aparece pendiente para que confirmés el efectivo recibido.",
      image: "/images/manual/administrador/03-aprobar-cierre.jpg",
      imageAlt: "Panel de turno de caja con cierre pendiente de aprobación para administración",
      caption: "Ruta /es/panel/caja · Al aprobar, el efectivo se acredita en Caja fuerte.",
      imagePosition: "top",
      steps: [
        {
          title: "Compará esperado contra contado",
          detail:
            "Revisá cuánto calculó el sistema, cuánto declaró el cajero y si hubo faltante o sobrante.",
        },
        {
          title: "Leé la nota de diferencia",
          detail:
            "El cajero no tiene botón de autorrelleno; si no cuadra, queda obligado a explicar el motivo al cerrar.",
        },
        {
          title: "Aprobá solo tras recibir el efectivo",
          detail:
            "Una vez contado el dinero físico en mano, pulsá Aprobar para que la base lo sume a la cuenta Caja fuerte.",
        },
      ],
      callout: {
        tone: "warn",
        label: "Control de diferencias",
        text: "Si un cajero dejó su turno abierto sin cerrar, también podés revisarlo y cerrarlo desde tu sesión de administrador.",
      },
    },
    {
      id: "adm-reportes",
      kind: "screen",
      section: "02 · Cierres y reportes",
      stepTag: "Paso 4",
      title: "Reportes y exportaciones",
      lead: "Consultá el cierre del día, el estado de resultados mensual y exportá la información para tu contabilidad.",
      image: "/images/manual/administrador/04-reportes.jpg",
      imageAlt: "Pantalla de reportes financieros con cierre del día y filtros",
      caption: "Ruta /es/panel/reportes · Solo los movimientos completados suman a totales.",
      imagePosition: "top",
      steps: [
        {
          title: "Elegí la fecha o pestaña",
          detail:
            "Revisá el detalle del cierre diario, el desglose por método de pago y los pendientes o anulados aparte.",
        },
        {
          title: "Consultá el estado de resultados",
          detail:
            "Compará ingresos frente a gastos por mes en córdobas con la tasa guardada en cada operación.",
        },
        {
          title: "Exportá tus archivos",
          detail:
            "Descargá reportes para archivo o revisión externa cuando cerrés semana o mes.",
        },
      ],
      callout: {
        tone: "info",
        label: "Tasa guardada",
        text: "Los reportes no recalculan cobros viejos si cambiás la tasa de cambio hoy: cada movimiento conserva su equivalente original.",
      },
    },
    {
      id: "adm-dinero",
      kind: "screen",
      section: "02 · Cierres y reportes",
      stepTag: "Paso 5",
      title: "Cuentas y métodos de pago",
      lead: "Configurá qué cuentas (caja, Caja fuerte, bancos) y qué métodos de pago están activos en recepción.",
      image: "/images/manual/administrador/05-dinero-cuentas.jpg",
      imageAlt: "Configuración de cuentas financieras, Caja fuerte y métodos de pago",
      caption: "Ruta /es/panel/administracion/dinero · Control de saldos, cuentas y comisiones.",
      imagePosition: "top",
      steps: [
        {
          title: "Supervisá saldos por moneda",
          detail:
            "El encabezado separa córdobas y dólares sin mezclar monedas de forma automática.",
        },
        {
          title: "Activá solo los métodos reales",
          detail:
            "Dejá encendidos únicamente los medios que aceptás (por ejemplo, Efectivo C$) para evitar errores en caja.",
        },
        {
          title: "Revisá auditoría y transferencias",
          detail:
            "Cada cambio de cuenta, método o categoría queda guardado en el historial de ajustes financieros.",
        },
      ],
      callout: {
        tone: "brand",
        label: "Sin borrar historial",
        text: "Si dejás de usar un método o cuenta, desactivalo en lugar de borrarlo para conservar los reportes históricos.",
      },
    },
    {
      id: "adm-roles",
      kind: "screen",
      section: "03 · Equipo y permisos",
      stepTag: "Paso 6",
      title: "Personal, roles y permisos de caja",
      lead: "Asigná el rol de cada cuenta y activá o apagá los 7 permisos específicos del puesto de cajero.",
      image: "/images/manual/administrador/06-roles-permisos.jpg",
      imageAlt: "Pantalla de Personal y roles con interruptores de permisos de cajero",
      caption: "Ruta /es/panel/administracion/roles · Cambios auditados automáticamente.",
      imagePosition: "top",
      steps: [
        {
          title: "Asigná roles con precisión",
          detail:
            "Los roles vigentes son Cliente, Cajero, Entrenador, Administrador y Superadministrador.",
        },
        {
          title: "Configurá los 7 permisos de caja",
          detail:
            "Decidí si caja puede ver cierre del día, resultado mensual, gráficos, saldos, gastos, cuentas por cobrar o anular cobros.",
        },
        {
          title: "Revisá el historial de cambios",
          detail:
            "Al pie queda registrado quién cambió cada rol o dato del personal y en qué fecha.",
        },
      ],
      callout: {
        tone: "warn",
        label: "Recomendación de seguridad",
        text: "Mantené apagado el permiso de «Anular cobros» en caja para que cualquier corrección pase por administración.",
      },
    },
    {
      id: "adm-entrenadores",
      kind: "screen",
      section: "03 · Equipo y permisos",
      stepTag: "Paso 7",
      title: "Entrenadores y accesos a clientes",
      lead: "Controlá qué entrenador puede ver el progreso y asistencia de cada socio, y aprobá solicitudes pendientes.",
      image: "/images/manual/administrador/07-entrenadores-accesos.jpg",
      imageAlt: "Gestor de entrenadores, asignaciones directas y solicitudes de acceso",
      caption: "Ruta /es/panel/administracion/entrenadores · Privacidad por asignación.",
      imagePosition: "top",
      steps: [
        {
          title: "Encendé o apagá la búsqueda",
          detail:
            "Elegí si los entrenadores pueden buscar clientes por nombre para pedir acceso, o si solo vos asignás.",
        },
        {
          title: "Aprobá o rechazá pedidos",
          detail:
            "Cada solicitud muestra el entrenador, el cliente y el origen del pedido antes de decidir.",
        },
        {
          title: "Asigná directamente",
          detail:
            "Podés vincular un cliente a un entrenador al instante y definir permisos de entrenamiento personalizado (rutina, meta y medidas).",
        },
      ],
      callout: {
        tone: "info",
        label: "Efecto inmediato",
        text: "Al aprobar o revocar una asignación, el cambio se refleja enseguida en el panel del entrenador.",
      },
    },
    {
      id: "adm-tarifas",
      kind: "screen",
      section: "04 · Catálogos y operación",
      stepTag: "Paso 8",
      title: "Planes y tarifas oficiales",
      lead: "Actualizá los precios en córdobas que usa caja al cobrar. El cambio se aplica en tiempo real a los nuevos cobros.",
      image: "/images/manual/administrador/08-planes-tarifas.jpg",
      imageAlt: "Editor de tarifas oficiales en córdobas para pase del día y planes",
      caption: "Ruta /es/panel/administracion/tarifas · También podés editar modalidades en Planes.",
      imagePosition: "top",
      steps: [
        {
          title: "Editá el monto en córdobas",
          detail:
            "Modificá el precio de Pase del día, Semanal, Quincenal o Mensual y guardá la tarjeta correspondiente.",
        },
        {
          title: "Impacto directo en recepción",
          detail:
            "Caja no puede escribir un precio distinto: el servidor valida y aplica la tarifa oficial vigente.",
        },
        {
          title: "Cobros pasados intactos",
          detail:
            "Actualizar una tarifa nunca altera comprobantes, vigencias ni reportes ya emitidos.",
        },
      ],
      callout: {
        tone: "brand",
        label: "Aviso al equipo",
        text: "Cuando cambiés una tarifa, avisale al personal de recepción antes de abrir el siguiente turno.",
      },
    },
    {
      id: "adm-disciplinas",
      kind: "screen",
      section: "04 · Catálogos y operación",
      stepTag: "Paso 9",
      title: "Disciplinas y horarios",
      lead: "Administrá las clases del gimnasio (como Boxeo o Zumba), su capacidad, duración y visibilidad pública.",
      image: "/images/manual/administrador/09-disciplinas.jpg",
      imageAlt: "Catálogo de disciplinas del gimnasio con estado activo o inactivo",
      caption: "Ruta /es/panel/administracion/disciplinas · Sesiones semanales en Horarios.",
      imagePosition: "top",
      steps: [
        {
          title: "Activá o pausá disciplinas",
          detail:
            "Una disciplina inactiva deja de mostrarse en el sitio público y en reservas sin borrar su historial.",
        },
        {
          title: "Ajustá cupo y duración",
          detail:
            "Definí intensidad, minutos por sesión y capacidad máxima por clase.",
        },
        {
          title: "Programá sesiones en Horarios",
          detail:
            "Desde Clases → Horarios creás bloques semanales y generás las sesiones para que los socios reserven.",
        },
      ],
      callout: {
        tone: "info",
        label: "Auditoría de cambios",
        text: "Al igual que tarifas, cada alta, edición o pausa de una disciplina queda registrada con usuario y fecha.",
      },
    },
    {
      id: "adm-operacion",
      kind: "screen",
      section: "04 · Catálogos y operación",
      stepTag: "Paso 10",
      title: "Operación, mensajes y ARM",
      lead: "Supervisá las reservas de clases, prospectos, mensajes del formulario de contacto y chats del asistente ARM.",
      image: "/images/manual/administrador/10-operacion.jpg",
      imageAlt: "Panel de operación con pestañas de resumen, reservas, prospectos, mensajes y ARM",
      caption: "Ruta /es/panel/operacion · Seguimiento comercial y atención digital.",
      imagePosition: "top",
      steps: [
        {
          title: "Revisá reservas y asistencia",
          detail:
            "Confirmá cuántas personas reservaron cada clase y su estado actualizado.",
        },
        {
          title: "Seguí prospectos y mensajes",
          detail:
            "Los contadores avisan si hay solicitudes pendientes o mensajes sin responder por el equipo.",
        },
        {
          title: "Controlá la bandeja de ARM",
          detail:
            "Leé las conversaciones del asistente web y respondé o ajustá su configuración cuando haga falta.",
        },
      ],
      callout: {
        tone: "brand",
        label: "Pedidos en línea",
        text: "Los pedidos de la tienda web se verifican y confirman en Ventas → Pedidos online.",
      },
    },
    {
      id: "adm-hub",
      kind: "screen",
      section: "04 · Catálogos y operación",
      stepTag: "Paso 11",
      title: "Centro de Administración",
      lead: "Un índice ordenado con todos los módulos de equipo, configuración, reportes internos y herramientas.",
      image: "/images/manual/administrador/11-administracion-hub.jpg",
      imageAlt: "Centro de Administración agrupando equipo, configuración y ayuda",
      caption: "Ruta /es/panel/administracion · Exclusivo para administración.",
      imagePosition: "top",
      steps: [
        {
          title: "Equipo y roles",
          detail:
            "Acceso rápido a Personal y roles, Entrenadores y accesos, y Equipo de entrenadores público.",
        },
        {
          title: "Configuración del catálogo",
          detail:
            "Enlace directo a Disciplinas, Planes y modalidades, Tarifas y Categorías de clientes.",
        },
        {
          title: "Ayuda y herramientas",
          detail:
            "Accedé a Reportes internos, Herramientas especiales y esta sección de manuales.",
        },
      ],
      callout: {
        tone: "info",
        label: "Solo administración",
        text: "Cajeros, entrenadores y clientes no pueden ver ni abrir ninguna ruta de /panel/administracion.",
      },
    },
    {
      id: "adm-ayuda",
      kind: "screen",
      section: "04 · Catálogos y operación",
      stepTag: "Paso 12",
      title: "Manuales del equipo y carga de datos",
      lead: "Desde Ayuda consultás este manual, descargás los manuales de los otros roles para capacitar y abrís la guía de carga.",
      image: "/images/manual/administrador/12-ayuda-manuales.jpg",
      imageAlt: "Pantalla de Ayuda y manuales con pestañas para cada rol y carga de datos",
      caption: "Ruta /es/panel/ayuda · Cada rol ve solo el manual que le corresponde.",
      imagePosition: "top",
      steps: [
        {
          title: "Cambiá de pestaña según el rol",
          detail:
            "Como administrador tenés acceso a Administrador, Caja, Entrenador y Cliente para capacitar a tu equipo.",
        },
        {
          title: "Descargá las presentaciones (.pptx)",
          detail:
            "Usá el botón «Descargar .pptx» para compartir el manual correcto a cada persona al incorporarla.",
        },
        {
          title: "Guía de carga de datos",
          detail:
            "La pestaña «Carga de datos» conserva el instructivo paso a paso para importar listados iniciales.",
        },
      ],
      callout: {
        tone: "brand",
        label: "Aislamiento por rol",
        text: "Un cajero solo puede abrir el manual de Caja, un entrenador solo el de Entrenador y un cliente solo el de Cliente (también bloqueado en la descarga).",
      },
    },
    {
      id: "adm-referencia",
      kind: "reference",
      section: "04 · Catálogos y operación",
      title: "Referencia rápida y buenas prácticas",
      subtitle: "Resumen de roles del sistema y respuestas rápidas para dirección.",
      refHeading: "Qué ve cada rol",
      refFootnote:
        "Todos los roles del personal (cajero, entrenador y administrador) exigen verificación en dos pasos (MFA).",
      rows: [
        { label: "Administrador", value: "Control total", note: "Finanzas, equipo, tarifas y 4 manuales" },
        { label: "Cajero", value: "Turno aislado", note: "Cobros, clientes y solo manual de Caja" },
        { label: "Entrenador", value: "Mis clientes", note: "Asistencia/progreso y solo manual Entrenador" },
        { label: "Cliente", value: "Mi cuenta", note: "Carnet, clases y solo manual de Cliente" },
        { label: "Inactividad en caja", value: "15 min", note: "Cierra sesión; el turno sigue hasta cerrarlo" },
        { label: "Turnos simultáneos", value: "1 máximo", note: "Evita mezclar efectivo entre cajeros" },
      ],
      faqHeading: "Preguntas frecuentes",
      faqs: [
        {
          question: "¿Por qué un cierre de caja todavía no suma en Caja fuerte?",
          answer:
            "Porque falta tu aprobación manual en Caja → Apertura y cierre de turno. Así confirmás el efectivo físico antes de sumarlo.",
        },
        {
          question: "¿Cómo restringo lo que ve un cajero nuevo?",
          answer:
            "Entrá a Administración → Personal y roles y apagá los interruptores de permisos de caja que no necesite.",
        },
        {
          question: "¿Puedo compartir el manual de Cliente por WhatsApp?",
          answer:
            "Sí. Descargá el .pptx desde Ayuda → Manual de cliente. Todos los manuales usan datos ficticios.",
        },
        {
          question: "¿Cómo debo proceder si necesito recuperar datos?",
          answer:
            "Nunca ejecutés instaladores ni cargas iniciales sobre datos reales; coordiná la recuperación desde un respaldo verificado.",
        },
      ],
      closing:
        "Strong Fitness Gym · Managua — Revisá cierres pendientes a diario y mantené activos los permisos mínimos por rol.",
    },
  ],
};
