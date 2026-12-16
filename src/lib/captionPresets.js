// Estruturas de legenda para os templates. O texto é o que a IA segue, parte a parte.
export const ESTRUTURAS = [
  {
    id: "emotiva",
    name: "Emotiva",
    text: [
      "1) Frase de abertura forte, que mostre a transformação do antes para o depois, a terminar com um emoji como 🔥.",
      "2) Uma ou duas frases sobre a peça ou o trabalho mostrado e o resultado, com cuidado e paixão.",
      '3) Uma frase emocional que começa por "Porque" e liga o objeto a uma história, uma paixão ou uma memória.',
      '4) Uma linha com 3 serviços ou valores do negócio, começada por 🔴 e separados por " | ".',
      "5) Uma linha começada por 📩 a convidar a enviar mensagem para saber o que o negócio pode fazer.",
      "6) Uma frase final curta e memorável, que feche a ideia da história.",
      'Trata o cliente por "o seu / a sua" (tratamento formal). Poucos emojis, só os indicados.',
    ].join("\n"),
  },
  {
    id: "direta",
    name: "Direta e curta",
    text: [
      "1) Uma frase curta e direta que diga o que se vê e o resultado.",
      "2) Uma linha com o que foi feito (serviço, material, acabamento), sem exageros.",
      "3) Uma linha final com convite a enviar mensagem.",
      "Tom simples e próximo, no máximo 2 emojis.",
    ].join("\n"),
  },
  {
    id: "promocional",
    name: "Promocional",
    text: [
      "1) Gancho na primeira linha, que desperte curiosidade ou mostre um benefício claro.",
      "2) Duas frases sobre o que o cliente ganha com este trabalho ou serviço.",
      "3) Uma linha com 3 vantagens, cada uma começada por ✔️.",
      "4) Chamada para ação clara e urgente (sem indicar preços nem prazos).",
    ].join("\n"),
  },
  {
    id: "historia",
    name: "Bastidores e história",
    text: [
      "1) Começa a contar a história da peça ou do projeto numa frase intrigante.",
      "2) Dois a três momentos do trabalho (o estado inicial, o processo, o resultado), em frases curtas.",
      "3) Uma frase que mostre o cuidado e o saber da equipa.",
      "4) Pergunta final que convide a comentar ou a partilhar uma história parecida.",
    ].join("\n"),
  },
];
