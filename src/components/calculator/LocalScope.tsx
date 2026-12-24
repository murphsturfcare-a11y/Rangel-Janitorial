import { ToolLink } from './Paths';
import styles from './BidTools.module.css';

const content:Record<string,string[]>={
  murrieta:['Murrieta office cleaning and floor care','Start with the rooms open to your team. Count offices, corridors and restrooms. Leave out warehouse space or tenant suites covered by another contract.','Day porter or evening crew?','A daytime porter can check busy restrooms and entries between visits. Ask us to separate those hours from regular evening service. Routine mopping and periodic floor refinishing also need separate schedules.'],
  sacramento:['Plan an after-hours clean in Sacramento','For a shop or small office, start with opening hours and the rooms staff use most. Tell us when we can enter, which rooms remain locked and who sets the alarm.','What changes the price?','A second restroom, restricted access or an added day can change the work. Compare two weekly schedules, then confirm access and any periodic floor care during the walkthrough.'],
  'walnut-creek':['Walnut Creek office cleaning','For a shared building, separate the work inside each suite from the lobby, lifts and common restrooms. Confirm which areas the property manager already covers before estimating.','A sample janitorial schedule','Each visit covers the agreed routine, such as vacuuming conference rooms and refilling dispensers. Our office sample includes detailed edge vacuuming monthly and refrigerator cleaning quarterly. Confirm who supplies paper and soap.'],
};
export function LocalScope({area}:{area:string}) {
  const copy=content[area];
  if (!copy) return null;
  return <section className={styles.route}>
    <span className={styles.kicker}>Plan your service</span>
    <h2 id="office-cleaning">{copy[0]}</h2><p>{copy[1]}</p>
    <h3 id="janitorial-scope">{copy[2]}</h3><p>{copy[3]}</p>
    <div className={styles.buttons}>
      <ToolLink area={area} href="/cleaning-calculator#cleaning-calculator">Estimate my office</ToolLink>
      <ToolLink area={area} href="/compare-cleaning-bids">Compare bids</ToolLink>
      <ToolLink area={area} href="/commercial-cleaning-quote#walkthrough">Request a walkthrough</ToolLink>
    </div>
  </section>;
}
