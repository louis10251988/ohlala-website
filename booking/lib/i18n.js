const STR = {
  en: {
    services: "Services",
    choose: "Choose a service",
    time: "Choose a time",
    details: "Your details",
    confirm: "Confirm visit",
    book: "Book visit",
    pay: "Confirm test payment",
    back: "Back",
    name: "Name",
    email: "Email",
    phone: "Mobile number",
    guests: "Extra guests, separated by commas",
    code: "Gift or promo code",
    note: "Note for the stylist",
    wait: "Join the waitlist",
    none: "No open times in this window.",
    policy: "You can move or cancel online until the cutoff before the visit.",
    testpay: "Test mode only. This preview does not charge a real card.",
    zone: "Your timezone",
    reviews: "Notes from clients",
    manage: "Change this visit",
    cancel: "Cancel visit",
    reschedule: "Move this visit",
    done: "You are booked",
    pending: "Request sent",
    calendar: "Add to calendar",
  },
  es: {
    services: "Servicios",
    choose: "Elige un servicio",
    time: "Elige una hora",
    details: "Tus datos",
    confirm: "Confirmar la cita",
    book: "Reservar",
    pay: "Confirmar pago de prueba",
    back: "Volver",
    name: "Nombre",
    email: "Correo",
    phone: "Celular",
    guests: "Invitados extra, separados por comas",
    code: "Código de regalo o promo",
    note: "Nota para el estilista",
    wait: "Unirme a la lista de espera",
    none: "No hay horarios abiertos en esta ventana.",
    policy: "Puedes mover o cancelar en línea hasta el límite antes de la cita.",
    testpay: "Solo modo de prueba. Esta vista no cobra una tarjeta real.",
    zone: "Tu zona horaria",
    reviews: "Notas de clientes",
    manage: "Cambiar esta cita",
    cancel: "Cancelar la cita",
    reschedule: "Mover esta cita",
    done: "Quedó reservado",
    pending: "Solicitud enviada",
    calendar: "Agregar al calendario",
  },
};

export function t(lang, key) {
  const pack = STR[lang] || STR.en;
  return pack[key] || STR.en[key] || key;
}

export function weekStart(lang) {
  return lang === "en" ? 0 : 1;
}
