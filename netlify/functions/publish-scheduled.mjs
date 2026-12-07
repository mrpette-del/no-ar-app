import { runDue } from "../lib/publisher.mjs";

// Função agendada do Netlify: corre de 5 em 5 minutos e publica o que já chegou à hora.
export default async () => {
  try {
    const summary = await runDue();
    console.log("publicador", JSON.stringify(summary));
  } catch (err) {
    console.error("publicador falhou:", err.message);
  }
};

export const config = { schedule: "*/5 * * * *" };
