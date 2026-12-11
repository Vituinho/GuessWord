const exams = [
  {
    minutes: 50,
    skills: "Leitura e compreensão oral",
    href: "https://www.efset.org/pt/ef-set-50/",
  },
  {
    minutes: 90,
    skills: "Leitura, compreensão oral, conversação e escrita",
    href: "https://www.efset.org/pt/4-skill/",
  },
];

export function EfSetCard() {
  return <section className="gw-panel gw-certification" aria-labelledby="ef-set-heading">
    <h2 id="ef-set-heading">Certifique sua proficiência em inglês</h2>
    <p>O EF SET oferece testes gratuitos com resultados alinhados ao QECR (CEFR), de A1 a C2.</p>
    <ul className="gw-certification-options">
      {exams.map(({ minutes, skills, href }) => <li key={minutes}>
        <h3>EF SET · {minutes} minutos</h3>
        <p>{skills}</p>
        <a className="gw-text-link" href={href}>Conhecer o teste de {minutes} minutos</a>
      </li>)}
    </ul>
    <details className="gw-chart-data"><summary>Sobre os certificados</summary>
    <p>Os dois testes oferecem certificado oficial personalizado, com link e PDF para compartilhar no currículo ou no LinkedIn.</p>
    <p>O Quick Check de 15 minutos fornece uma estimativa de nível, sem certificado. A aceitação do certificado varia conforme a instituição, o empregador e os requisitos oficiais.</p>
    <p>O GuessWord fornece esta informação como recurso educacional independente. O teste e o certificado são oferecidos pelo EF SET.</p>
    </details>
  </section>;
}
