// English version of ../smokeTest.js (the internal /smoke-test page), same shape.

export const smokeTestPage = {
  eyebrow: 'Smoke Test and Smoke Study',
  title: 'Smoke Test — Airflow Visualization Test',
  lead: [
    'LWN Engenharia performs airflow visualization tests using smoke, known as Smoke Test or Smoke Study, in cleanrooms, aseptic process areas and clean-air equipment. We assess how air moves through critical regions and record evidence for the qualification of rooms and equipment.',
    'The study supports qualifications, investigations and audits, with technical documentation that demonstrates how the air behaves under the tested conditions.',
  ],
  areas: ['Cleanrooms', 'Aseptic process areas', 'Aseptic filling lines', 'Unidirectional flow modules', 'Biological safety cabinets', 'Isolators', 'Laboratories', 'Hospital facilities'],
  norms: ['ISO 14644-3'],
  why: {
    title: 'What does the Smoke Test reveal about airflow?',
    paragraphs: [
      'With smoke, we make visible what instruments only measure indirectly: the real trajectory of air inside the room, the equipment or the isolator.',
      'During the test we identify deviations that could compromise the protection of critical regions and guide the necessary adjustments:',
    ],
    goals: [
      'Direction and flow pattern — turbulence, reflux, recirculation and stagnation zones',
      'Influence of operations — the effect of operators, material supply and line interventions',
      'First Air — does filtered air reach the product exposure points directly?',
    ],
    closing:
      'In unidirectional flow zones, we check whether filtered air reaches the product exposure points and critical surfaces directly.',
  },
  analyses: [
    {
      title: 'How we perform the assessment',
      text: 'We define the critical points, test conditions and interventions to be assessed with the client, according to the protocol and script planned for the project.',
    },
    {
      title: 'Static condition (at rest)',
      text: 'We observe the airflow with the area prepared and unoccupied, with the air conditioning and equipment in the configuration defined for the test.',
    },
    {
      title: 'Dynamic condition (in operation)',
      text: 'We record air behavior during the simulation of representative routines and interventions, such as component supply, material movement and line adjustments. After adjustments, the final configuration is assessed in the "As Certified" condition.',
    },
    {
      title: 'Records and deliverables',
      text: 'Depending on the scope, deliverables may include raw recordings, edited videos identifying scenarios and interventions, executed protocols and a technical report with evidence, observations and conclusions — supporting qualifications, investigations and audits.',
    },
    {
      title: 'Preliminary study and adjustments',
      text: 'To investigate deviations or assess adjustments, the scope may include a Pre-Smoke in the "As Found" condition, with polycarbonate sheets and temporary physical barriers (mockups) to evaluate enclosure alternatives. LWN can design, supply and install the final enclosure, such as polycarbonate.',
    },
    {
      title: 'Technical references',
      items: [
        'ISO 14644-3 — airflow direction and visualization test',
        'Annex 1 of the PIC/S Guide to Good Manufacturing Practice (where applicable)',
      ],
    },
  ],
  sectors: {
    title: 'Where the Smoke Test makes the difference',
    lead:
      'The study can be applied in cleanrooms, manipulation and filtration areas, aseptic filling lines, unidirectional flow modules, biological safety cabinets and isolators — for the pharmaceutical, biotechnology, laboratory and hospital industries with controlled environments.',
    list: [
      { title: 'Cleanrooms', text: 'Visualization of the overall airflow and identification of low-renewal or recirculation zones.' },
      { title: 'Manipulation and filtration areas', text: 'Assessment of critical zone protection during operation and interventions.' },
      { title: 'Aseptic filling lines', text: 'Verification of First Air and the air trajectory over the product exposure points.' },
      { title: 'Unidirectional flow modules', text: 'Confirmation that filtered air reaches critical surfaces directly, without turbulence.' },
      { title: 'Biological safety cabinets', text: 'Testing of the flow pattern and containment during routine simulation.' },
      { title: 'Isolators', text: 'Validation of the internal unidirectional flow and the process containment barriers.' },
    ],
  },
  differentials: {
    title: 'LWN differentials',
    paragraphs: [
      'With more than 30 years of experience, LWN Engenharia has established itself as a reference in the execution of tests, qualifications and certifications in controlled environments.',
      'We currently serve more than 100 active clients, with a robust structure of calibrated instruments and a team of highly trained and qualified professionals.',
      'Our commitment is to offer a personalized schedule, tailored to each client’s needs, ensuring agility, reliability and safety at every stage.',
    ],
  },
  cta: {
    title: 'Ready to qualify the airflow of your critical areas?',
    text: 'Tell us which areas, equipment and conditions need to be assessed. If you have a protocol, a list of interventions or a sketch of the current setup, send it over so our team can size the study.',
  },
};
