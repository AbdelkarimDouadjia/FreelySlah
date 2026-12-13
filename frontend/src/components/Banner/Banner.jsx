import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FiArrowUpRight, FiArrowRight, FiArrowLeft, FiSearch, FiPlus, FiCheck } from "react-icons/fi";
import { t } from "../../i18n";

export default function Banner() {
  const [target, setTarget] = useState("/findservice");
  const [stage, setStage] = useState(0);
  const [selected, setSelected] = useState([]);
  const navigate = useNavigate();
  const roles = [t("Ceramic artist"), t("Photographer"), t("Web designer")];
  const steps = [t("A ceramics collection"), t("A product shoot"), t("An online shop")];
  const toggle = () => setSelected(old => old.includes(stage) ? old.filter(i => i !== stage) : [...old, stage]);
  return <section className="atelier">
    <div className="pitch">
      <h1>{t("Big ideas.")}<br/><em>{t("Right people.")}</em></h1>
      <p>{t("Find freelancers, local experts and makers in Algeria. Hire one person or put together a whole team.")}</p>
      <form role="search" aria-label={t("Browse the marketplace")} onSubmit={event => {
        event.preventDefault();
        const q = event.currentTarget.elements.query.value.trim();
        navigate(q ? target + "?search=" + encodeURIComponent(q) : target);
      }}>
        <select aria-label={t("Search in")} value={target} onChange={event => setTarget(event.target.value)}>
          <option value="/findservice">{t("Services")}</option>
          <option value="/findtalent">{t("Talent")}</option>
          <option value="/findproduct">{t("Products")}</option>
          <option value="/findjob">{t("Projects")}</option>
        </select>
        <input type="search" name="query" aria-label={t("Search")} placeholder={t("What do you need?")} />
        <button aria-label={t("Search")}><FiSearch /></button>
      </form>
      <div className="start-links">
        <Link to="/createproject">{t("Post a project")} <FiArrowUpRight/></Link>
        <Link to="/findservice?mode=onsite">{t("Find a local professional")} <FiArrowUpRight/></Link>
      </div>
    </div>
    <div className="cover" data-stage={stage}>
      <svg className="sunprint" viewBox="0 0 500 500" aria-hidden="true">
        {Array.from({length:14},(_,n)=><ellipse key={n} cx="250" cy="145" rx="84" ry="144" transform={`rotate(${n*360/14} 250 250)`}/>)}
      </svg>
      <img src="/studio/atelier.webp" width="920" height="1150" alt="" {...{ fetchpriority: "high" }}/>
      <svg className="inkline" viewBox="0 0 500 500" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round">
        <path d="M100 121l-22 -8m31 -8L89 81m40 14-4-25M399 178c68 23 71 116 10 92-50-19 42-69 84 39"/>
      </svg>
      <button className="role-tag" onClick={toggle} aria-pressed={selected.includes(stage)} title={t("Try building a team")}>
        {selected.includes(stage) ? <FiCheck/> : <FiPlus/>}{roles[stage]}
      </button>
      <div className="story-bar">
        <div aria-live="polite">
          <small>{selected.length===3 ? t("Example team") : t("Try building a team")} · <bdi>{selected.length}/3</bdi></small>
          <strong key={stage}>{steps[stage]}</strong>
        </div>
        <button aria-label={t("Previous role")} onClick={()=>setStage((stage+2)%3)}><FiArrowLeft/></button>
        <button aria-label={t("Next role")} onClick={()=>setStage((stage+1)%3)}><FiArrowRight/></button>
      </div>
      {selected.length>0 && <div className="crew-list" aria-live="polite"><small>{t("Example team")}</small>{selected.map(i=><button key={i} onClick={()=>setSelected(selected.filter(n=>n!==i))}>{roles[i]} ×</button>)}</div>}
    </div>
  </section>;
}
