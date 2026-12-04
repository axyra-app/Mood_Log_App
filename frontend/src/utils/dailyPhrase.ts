const bogotaDate = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: 'numeric',
});

const phrases = [
  'No tienes que resolverlo todo hoy. Un paso pequeño también cuenta.',
  'Puedes recordar un momento sin sacar una conclusión sobre todo el día.',
  'Una palabra basta para dejar constancia de este momento.',
  'Si hoy no encuentras las palabras, puedes dejar la página abierta.',
  'A veces dos cosas distintas se sienten ciertas al mismo tiempo.',
  'Lo que sentiste merece un lugar, incluso si todavía no sabes cómo nombrarlo.',
  'Puedes poner un punto aquí y volver a esta página cuando quieras.',
  'Un día puede tener de todo. Puedes elegir qué momento guardar.',
  'Tu nota puede ser tan sencilla como lo que dirías en voz baja.',
  'Puedes escribir lo que pasó sin decidir todavía qué significa.',
  'Una página puede guardar algo que nadie más vio.',
  'Hay días que caben en una frase y otros que se quedan en una palabra.',
  'Si hoy se sintió distinto a ayer, puedes anotar esa diferencia.',
  'Puedes dejar una pregunta abierta en tu diario.',
  'Si hubo un silencio que recuerdas, también tiene sitio aquí.',
  'Hoy puedes escribir solo la parte de la historia que quieras conservar.',
  'Lo cotidiano también deja huella. Una línea puede guardarla.',
  'Puedes volver a esta entrada y leerla con otros ojos.',
  'Si el día fue confuso, puedes anotarlo tal como fue.',
  'Lo que cambió en mitad del día también forma parte de él.',
  'No hace falta que lo dejes bonito. Basta con que sea tuyo.',
  'Quizás recuerdes una conversación, un gesto o el rato entre ambos.',
  'Puedes guardar cómo te sentías antes de que el día terminara.',
  'Una frase breve puede decir exactamente lo que necesitabas decir.',
  'Puedes detenerte en un detalle sin repasar el día entero.',
  'Estar cansado también es algo que puedes dejar escrito.',
  'Si hoy te faltó tiempo, este momento puede ocupar solo una línea.',
  'Puedes escribir sobre lo que quedó pendiente sin resolverlo aquí.',
  'Si lo único que recuerdas es una sensación, puedes partir de ahí.',
  'Hoy también puedes elegir guardar un momento cualquiera.',
  'Al cerrar el mes, puedes quedarte con una escena de este día.',
];

export function phraseForDate(now: Date): string {
  const day = Number(bogotaDate.formatToParts(now).find(part => part.type === 'day')?.value);
  return phrases[day - 1] ?? '';
}
