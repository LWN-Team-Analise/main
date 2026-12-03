// English version of ../gases.js (the internal /gases page), same shape.

export const gasesPage = {
  eyebrow: 'LWN now also validates industrial gases',
  title: 'Certification and Qualification of Industrial Gases with Technical Excellence',
  lead: [
    'LWN Engenharia offers specialized solutions for the qualification and certification of industrial gases, focused on assessing quality parameters, on reliable results and on meeting the applicable technical and regulatory requirements.',
    'With specialized professionals and suitable measuring instruments, we help control risks and ensure operational safety and the quality of industrial processes.',
  ],
  gases: ['Compressed air', 'Breathing air', 'Nitrogen', 'Oxygen', 'Carbon dioxide', 'Hydrogen', 'Helium', 'Acetylene', 'Argon'],
  norms: ['ANVISA', 'RDC 658/2022', 'ISO 8573', 'GMP'],
  why: {
    title: 'Why invest in the certification and qualification of industrial gases?',
    paragraphs: [
      'Gases such as compressed air, breathing air, nitrogen, oxygen, carbon dioxide, hydrogen, helium, acetylene and argon are widely used in critical processes in the pharmaceutical, cosmetics, food and hospital industries.',
      'Impurities, microbiological contaminants, moisture, solid particles or oil residues in these gases can directly compromise product quality, process safety and patient health.',
      'Gas qualification and certification ensures compliance with the requirements of ANVISA, RDC 658/2022, ISO 8573 and other Good Manufacturing Practices (GMP), and is essential to:',
    ],
    goals: [
      'Meet audits and regulatory bodies',
      'Ensure the purity and safety of the gases used',
      'Validate the performance of distribution systems',
      'Reduce contamination risks in cleanrooms',
    ],
    closing:
      'With a suitable qualification plan, you can be sure that your gases meet the established standards and are ready for use with complete reliability.',
  },
  analyses: [
    { title: 'Dew Point Analysis', items: ['Temperature analysis', 'Humidity measurement', 'Water mass quantification'] },
    { title: 'Oil Content Verification', text: 'Quantification of oil emulsion mass by mass spectrometry.' },
    {
      title: 'Gaseous Contaminant Analysis',
      items: ['Oxygen content', 'Carbon monoxide', 'Carbon dioxide', 'Nitric oxide', 'Nitrogen dioxide', 'Sulfur dioxide'],
    },
    {
      title: 'Non-viable Particle Count',
      text: 'We use state-of-the-art, latest-generation counters, capable of fast measurements across a wide range of particle sizes.',
    },
    {
      title: 'Microbiological analysis',
      text: 'A variety of culture media to identify different types of organisms and quantify colony-forming units (CFU).',
      items: ['Aerobes', 'Anaerobes', 'Bacteria', 'Fungi', 'Yeasts', 'Airborne particles', 'Mesophiles'],
    },
    {
      title: 'Noble gas purity analysis',
      text: 'Purity measurement by gas chromatography, with a wide range of units of measurement.',
    },
    {
      title: 'Specialized consulting',
      text: 'Support from specialized technicians to solve a wide variety of problems in noble gas and compressed air networks, with protocols tailored to each client’s needs.',
    },
  ],
  // The Fluxo Móvel (mobile flow) leaflet by LWN Team Análise: sampling equipment taken to the point of use.
  mobileFlow: {
    title: 'Fluxo Móvel: sampling goes wherever the line is.',
    text: 'Developed by LWN Team Análise, the Fluxo Móvel takes sampling to the points of use, even in hard-to-reach areas, with a flow certified and validated for the purpose of each test.',
    features: [
      { title: 'Easy to move', text: 'A wheeled frame for sampling in hard-to-reach areas.' },
      { title: 'Representative sampling', text: 'Only what is present in the line is sampled.' },
      { title: 'Certified flow', text: 'Certified and validated for its intended use, with no cross-contamination.' },
    ],
    image: { src: '/assets/gases/fluxo-movel-1040.webp', small: '/assets/gases/fluxo-movel-600.webp', width: 1043, height: 1474 },
    alt: 'Leaflet (in Portuguese) for the Fluxo Móvel by LWN Team Análise: the wheeled sampling equipment, easy to move for sampling in hard-to-reach areas, representative sampling (only what is present in the line is sampled) and a flow certified and validated for its intended use. Below, what only LWN offers: a tailored schedule, constant renewal, safety with no cross-contamination, high-tech materials and direct access to the specialist, with phone (11) 4116-9210, site gases.lwnengenharia.com.br and address R. Voluntários da Pátria, 654, São Paulo.',
  },
  sectors: {
    title: 'We Serve the Main Sectors of Industry',
    lead:
      'We work with companies that use gases in critical processes and controlled environments, offering complete certification and qualification based on national and international standards.',
    list: [
      { title: 'Pharmaceutical Industry', text: 'Sterile environments and cleanrooms require certified gases to ensure safety and compliance.' },
      { title: 'Hospitals and Clinics', text: 'Medical gases, such as oxygen and compressed air, must meet rigorous purity and safety standards.' },
      { title: 'Research Laboratories', text: 'Pure, controlled gases are essential for chemical reactions, analyses and reproducible experiments.' },
      { title: 'Cosmetics Industry', text: 'Gases used in the production of cosmetics must be validated to prevent contamination.' },
      { title: 'Biotechnology Centers', text: 'Environments with high demands for microbiological control and the quality of gaseous inputs.' },
      { title: 'Food Industry', text: 'Gases are used in packaging, modified atmospheres and production, requiring microbiological control.' },
      { title: 'Packaging Industry', text: 'Filling and pressurization processes require controlled gases to ensure the integrity of the final product.' },
      { title: 'Electronics Industry', text: 'Gases such as nitrogen and argon are used in soldering, cleaning and high-precision manufacturing processes.' },
    ],
  },
  differentials: {
    title: 'The LWN Difference',
    paragraphs: [
      'With more than 30 years of experience, LWN Engenharia has established itself as a reference in carrying out tests, qualifications and certifications in controlled environments.',
      'We currently serve more than 100 active clients, with a robust structure of calibrated instruments and a team of highly trained and qualified professionals.',
      'Our commitment is to offer a personalized schedule, adapted to each client’s needs, ensuring agility, reliability and safety at every stage.',
    ],
  },
  cta: {
    title: 'Ready to ensure your gases are compliant?',
    text: 'Fast, technical service for companies all over Brazil.',
  },
};
