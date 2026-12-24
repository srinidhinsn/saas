import React, { useEffect, useRef, useState } from 'react';
import emailjs from '@emailjs/browser';
import ClientIdModal from './ClientIdModal';

// Place the demo video in the public folder.
const demoVideo = { src: '/Demo.webm', poster: '' };

// Paste your two existing base64 data URIs here (copy them from the old file),
// or point these at image files in /public (e.g. '/tekhawk-logo.png').
const LOGO_SRC = './logo.png';
const EMBLEM_SRC = './logo.png';

// ── Theme class strings (all from the tailwind config tokens) ────────────────
const WRAP = 'mx-auto w-full px-5';
const SECTION = 'py-8 md:py-8';
const EYEBROW = 'mb-3 text-micro font-bold uppercase tracking-widest text-brand';
const H2 = 'text-heading-md md:text-heading-lg text-brand-dark';
const MUTED = 'text-body text-copy';
const BTN = 'inline-flex items-center justify-center gap-2 rounded-btn border border-brand bg-brand px-5 py-3 text-body-sm font-bold text-white shadow-button transition-colors hover:border-brand-dark hover:bg-brand-dark disabled:opacity-60';
const BTN_ALT = 'inline-flex items-center justify-center gap-2 rounded-btn border border-brand-line bg-brand-light px-5 py-3 text-body-sm font-bold text-brand-dark transition-colors hover:bg-brand-soft';
const NAV_LINK = 'block rounded-button px-3 py-2 text-ui font-semibold text-ink-tab transition-colors hover:bg-brand-light hover:text-brand-dark';
const LABEL = 'mb-1 block text-micro font-bold uppercase tracking-wide text-ink-muted';
const FIELD =
  'w-full h-control px-item-sm rounded-button-sm border border-brand-line bg-surface text-ui text-ink ' +
  'outline-none placeholder:text-ink-faint transition-colors focus:border-brand-ring focus:shadow-focus-ring';
const TEXTAREA = FIELD.replace('h-control', 'min-h-[7rem] py-2');
const BULLET = "relative pl-4 before:absolute before:left-0 before:text-brand before:content-['•']";

// Scroll-reveal (the observer in the effect removes the two hidden-state classes)
const REVEAL = 'opacity-0 translate-y-4 transition-all duration-700 ease-out';
const RV = { 'data-reveal': '' };

// ── Content ──────────────────────────────────────────────────────────────────
const PRODUCTS = [
  { n: '01', name: 'NEST', modes: 'Delivery', ideal: 'Cloud kitchens, delivery-only restaurants and virtual food brands.' },
  { n: '02', name: 'LIFT', modes: 'Walk-in · Takeaway', ideal: 'Food courts, tea and coffee counters, juice bars and street-food trucks.' },
  { n: '03', name: 'GLIDE', modes: 'Dine-in', ideal: 'Family, casual and fine dining restaurants serving guests at tables.' },
  { n: '04', name: 'SWIFT', modes: 'Walk-in · Takeaway · Delivery', ideal: 'Quick-service restaurants, café counters and fast-food outlets offering counter service, takeaway and delivery.' },
  { n: '05', name: 'RISE', modes: 'Dine-in · Takeaway', ideal: 'Vegetarian, traditional family and small neighborhood restaurants offering table service and takeaway.' },
  { n: '06', name: 'FLIGHT', modes: 'Dine-in · Takeaway · Delivery', ideal: 'Family restaurants, multi-cuisine restaurants and pizzerias offering table service, takeaway and delivery.' },
  { n: '07', name: 'APEX', modes: 'Dine-in · Walk-in · Takeaway · Delivery', ideal: 'Large family restaurants, all-day dining restaurants and restaurant-café hybrids serving customers in all four ways.' },
];

const ADVANTAGES = [
  ['01 / SEE', '◉', 'Hawk Vision', 'See what others overlook.', 'See what drives demand, sales and costs with optional Business Analytics. Discover opportunities you might otherwise miss.'],
  ['02 / FOCUS', '⌖', 'Hawk Focus', 'Know what matters.', 'Find what matters faster. Identify delays, stock pressures and cost-saving opportunities.'],
  ['03 / ACT', '✦', 'Hawk Precision', 'Make every action count.', 'Manage orders, kitchen tickets and billing with simple, accurate workflows. Make every action count.'],
  ['04 / ADAPT', '⤢', 'Hawk Adapt', 'Fit the way you work.', 'Choose the software and business solutions that fit your business today, and expand as your needs change.'],
  ['05 / RISE', '↗', 'Hawk Ascent', 'Build toward what comes next.', 'Use optional Business Analytics to plan better, reduce avoidable costs, understand margins and make informed growth decisions.'],
];

const ADDONS = [
  {
    icon: '▣', title: 'Inventory Management', journey: 'inventory', label: 'Inventory Management',
    lead: 'Manage two distinct stocks: raw ingredients and prepared dishes ready to serve.',
    benefits: [
      ['Know what you have', 'See raw materials in kilograms or other units, and prepared dishes in pieces or plates.'],
      ['Understand what gets used', 'Follow stock consumption as your kitchen prepares and sells food.'],
      ['Plan purchases with confidence', 'Spot items that may need replenishment before they run short.'],
    ],
    tag: 'Available separately · Annual subscription',
  },
  {
    icon: '↗', title: 'Business Analytics', journey: 'analytics', label: 'Business Analytics',
    lead: 'AI-powered analytics. Understand your business, reduce avoidable costs and plan for growth.',
    benefits: [
      ['See how your business is doing', 'Explore eight connected business views, from orders and service capacity to sales and profitability.'],
      ['Find what needs attention', 'Explore possible waste, cost pressure and changing stock or sales patterns.'],
      ['Know what to do next', 'Use findings to plan production, evaluate pricing, manage costs and make informed growth decisions.'],
    ],
    tag: 'Comprehensive solution · Annual subscription',
    note: 'Predictive insights and recommended actions are subject to release availability.',
  },
  {
    icon: '♙', title: 'Additional User Access',
    lead: 'Give more people on your team their own access, without sharing logins.',
    benefits: [
      ['Add another team member', 'Expand beyond the three user access slots included with your POS software.'],
      ['Choose what they can see', 'Give a waiter access to orders, or a cashier access to billing, as permitted.'],
      ['Keep control with the owner', 'The owner can manage access to the features included in the subscription.'],
    ],
    tag: 'Available separately · Annual subscription',
  },
];

const PARTNERS = [
  ['POS & hardware resellers', 'Businesses already supporting billing systems, printers and POS hardware.'],
  ['IT service providers', 'Technology consultants and implementation specialists serving local businesses.'],
  ['Restaurant industry consultants', 'Professionals advising restaurant operators on setup and operational improvement.'],
  ['Referral & regional sales partners', 'Professionals with trusted relationships in the hospitality industry.'],
];

// ── Demo animation (plain script; elements are located by data-* hooks and
//    built with Tailwind classes — nothing depends on a stylesheet) ───────────
const demoScript = `
(function(){
const PILL='ui-pill', PILL_ON='bg-brand text-white';
const STEP='flex flex-col items-center gap-1 rounded-panel border px-1 py-2 text-center text-micro transition-colors';
const STEP_IDLE='border-line bg-surface text-ink-muted';
const STEP_ON='border-brand-ring bg-brand-soft text-brand-dark shadow-panel';
const modeLabels={dinein:'Dine-in',walkin:'Walk-in',takeaway:'Takeaway',delivery:'Delivery'};
const modeKeys={'Dine-in':'dinein','Walk-in':'walkin','Takeaway':'takeaway','Delivery':'delivery'};
const journeys={
 walkin:{first:'Customer arrives',arrival:'Customer walks into the food outlet',startIcon:'🚪',food:'Food prepared',prep:'Staff prepares the food and calls the token',finish:'Collect & go',end:'Customer collects food and leaves',icon:'🥪'},
 takeaway:{first:'Customer arrives',arrival:'Customer arrives for a parcel order',startIcon:'🚪',food:'Food packed',prep:'Kitchen prepares and packs the food',finish:'Collect parcel',end:'Customer collects the parcel and leaves',icon:'🥡'},
 delivery:{first:'Order received',arrival:'Delivery order arrives at the outlet',startIcon:'📱',food:'Food packed',prep:'Kitchen prepares and packs the order',finish:'Rider picks up',end:'Delivery partner collects the order',icon:'🛵'},
 dinein:{first:'Guests seated',arrival:'Guests arrive and are seated at a table',startIcon:'🍽️',food:'Food prepared',prep:'Kitchen prepares the order',finish:'Food served',end:'Staff serves the food at the table',icon:'🍽️'}
};
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const touch=matchMedia('(hover: none), (pointer: coarse)');
let active=null, delay=null; const controllers=[];
function stop(){clearTimeout(delay);delay=null;if(active){active.stop();active=null}}
function start(c){stop();active=c;c.play()}
function role(root,name){return root.querySelector('[data-role="'+name+'"]')}
function stepEl(icon,label,on){const el=document.createElement('div');el.className=STEP+' '+(on?STEP_ON:STEP_IDLE);const b=document.createElement('b');b.className='text-lg leading-none';b.textContent=icon;const s=document.createElement('small');s.textContent=label;el.append(b,s);return el}
document.querySelectorAll('[data-subplan]').forEach(card=>{
 const keys=card.dataset.modes.trim().split(' · ').map(x=>modeKeys[x]);
 const panel=role(card,'journey'), modes=role(panel,'modes'), flow=role(panel,'flow'), hint=role(panel,'hint'), button=role(panel,'play');
 keys.forEach(k=>{const el=document.createElement('span');el.className=PILL;el.textContent=modeLabels[k];modes.append(el)});
 let n=0,timer=null,manualPause=false;
 function render(){const k=keys[Math.floor(n/4)%keys.length],j=journeys[k],post=k==='dinein',step=n%4;
 const labels=post?['Guests seated','Order & prepare','Food served','Pay bill']:[j.first,'Order & pay',j.food,j.finish];
 const icons=post?[j.startIcon,'🧾',j.icon,'💳']:[j.startIcon,'💳','👩‍🍳',j.icon];
 const captions=post?[j.arrival,'Staff records the order and kitchen prepares it',j.end,'Customer settles the bill']:[j.arrival,k==='delivery'?'Payment is confirmed':'Customer places the order and pays',j.prep,j.end];
 [...modes.children].forEach((el,i)=>{el.className=PILL+(keys[i]===k?' '+PILL_ON:'')});
 flow.replaceChildren(...labels.map((label,i)=>stepEl(icons[i],label,i===step)));hint.textContent=captions[step]+'.';}
 const c={card,play(){if(timer)return;render();button.textContent='Pause';timer=setInterval(()=>{n=(n+1)%(keys.length*4);render()},1500)},stop(){clearInterval(timer);timer=null;button.textContent='Play'},get paused(){return manualPause},resetPause(){manualPause=false}};controllers.push(c);render();
 card.addEventListener('pointerenter',e=>{if(e.pointerType!=='mouse'||reduced.matches||manualPause)return;clearTimeout(delay);delay=setTimeout(()=>start(c),350)});
 card.addEventListener('pointerleave',e=>{if(e.pointerType!=='mouse')return;clearTimeout(delay);if(active===c)stop();manualPause=false});
 button.addEventListener('click',()=>{if(active===c){manualPause=true;stop()}else{manualPause=false;start(c)}});
});

const addonStories={inventory:[
 ['📦','Raw materials','Rice stock','Record raw ingredients separately from prepared dishes.',100,'10 kg received'],
 ['📋','Recipe','Ingredients to dishes','Map ingredient quantities to recipes and record production.',80,'Illustrative: 2 kg rice used'],
 ['🍳','Prepared dishes','Idli stock','Track prepared dishes in pieces and serving units.',100,'200 idlis · 100 plates'],
 ['▣','Stock balance','Two stock balances','Track ingredient consumption and dishes served separately.',76,'24 plates served · 76 plates remain']
],analytics:[
 ['▥','Business at a glance','How is my business doing?','Review key business measures together to identify priorities.',0,'Sales · orders · stock · occupancy'],
 ['📋','Orders','When and where do orders build up?','Compare order status, service modes, demand by time and processing times to plan staffing and reduce delays.',0,'Example: lunch demand peaks'],
 ['◷','Services','How well is capacity used?','Compare service modes, dining areas, occupied and vacant tables and long-occupied tables to plan seating and service.',0,'Example: 8 of 16 tables occupied'],
 ['🍽','Menu','Which dishes drive demand?','Compare item quantities by service, area and time; review preparation times where recorded to plan the menu and kitchen.',0,'Example: idli demand peaks at breakfast'],
 ['₹','Billing','How are invoices and payments distributed?','Review invoice values by dining area, payment method and time to understand collections and investigate gaps.',0,'Example: cash · UPI · card'],
 ['📦','Inventory','Where is stock and cost tied up?','Review raw and prepared stock, recipe costs, batch readiness and purchase prices to plan purchases and reduce excess.',0,'Example: compare ingredient cost per serving'],
 ['↗','Sales','What drives revenue and margin?','Compare sales and estimated gross profit across business dimensions to evaluate pricing and product mix.',0,'Example: sales versus estimated ingredient cost'],
 ['✦','Insights & Recommended Actions','What should I do next?','Review findings across records and suggested actions to plan better, control costs and pursue growth.',0,'Example: prepare for peak demand']
]};
document.querySelectorAll('[data-addon]').forEach(panel=>{
 const card=panel.closest('[data-addon-card]'), key=panel.dataset.addon, data=addonStories[key], modes=role(panel,'modes'), flow=role(panel,'flow'), hint=role(panel,'hint'), visual=role(panel,'visual'), button=role(panel,'play');
 let n=0,timer=null,manualPause=false;
 modes.innerHTML='<span class="'+PILL+' '+PILL_ON+'">'+(key==='inventory'?'Stock to kitchen':'Data to decisions')+'</span><span class="'+PILL+'">Illustrative demo</span>';
 function render(){const d=data[n];flow.replaceChildren(...data.map((item,i)=>stepEl(item[0],item[1],i===n)));hint.textContent=d[3];visual.replaceChildren();const heading=document.createElement('strong');heading.className='text-ui font-bold text-brand-dark';heading.textContent=d[2];visual.append(heading);if(key==='inventory'){const rows=[['Raw materials',n===0?'10 kg rice':'8 kg rice',n===0?100:80],['Prepared dishes',n<2?'Not yet recorded':n===2?'200 idlis / 100 plates':'152 idlis / 76 plates',n<2?0:n===2?100:76]];rows.forEach(([label,value,pct])=>{const box=document.createElement('div');box.className='grid gap-1';const text=document.createElement('small');text.className='text-ui-sm text-ink-soft';text.textContent=label+' · '+value;const meter=document.createElement('div');meter.className='h-2 w-full overflow-hidden rounded-badge bg-brand-soft';const fill=document.createElement('i');fill.className='block h-full rounded-badge bg-brand transition-all duration-700';fill.style.width=pct+'%';meter.append(fill);box.append(text,meter);visual.append(box)})}else{const summary=document.createElement('div');summary.className='rounded-button border border-brand-line bg-brand-light p-3 text-center text-ui font-bold text-brand-dark';summary.textContent=['Business overview','Demand → staffing','Occupancy → capacity','Item demand → production','Invoices → payment review','Stock & cost → purchase planning','Revenue & margin → pricing','Findings → informed action'][n];visual.append(summary)}const note=document.createElement('small');note.className='text-micro text-ink-muted';note.textContent=d[5];visual.append(note)}
 const c={card,play(){if(timer)return;render();button.textContent='Pause';timer=setInterval(()=>{n=(n+1)%data.length;render()},key==='analytics'?5500:3200)},stop(){clearInterval(timer);timer=null;button.textContent='Play'},get paused(){return manualPause},resetPause(){manualPause=false}};controllers.push(c);render();
 card.addEventListener('pointerenter',e=>{if(e.pointerType!=='mouse'||reduced.matches||manualPause)return;clearTimeout(delay);delay=setTimeout(()=>start(c),350)});
 card.addEventListener('pointerleave',e=>{if(e.pointerType!=='mouse')return;clearTimeout(delay);if(active===c)stop();manualPause=false});
 button.addEventListener('click',()=>{if(active===c){manualPause=true;stop()}else{manualPause=false;start(c)}});
});

if('IntersectionObserver' in window){
 const visible=new Map();
 const target=c=>role(c.card,'journey');
 const score=c=>{const e=visible.get(target(c));if(!e||!e.isIntersecting)return 0;return e.intersectionRect.height/Math.max(1,Math.min(e.boundingClientRect.height,e.rootBounds?e.rootBounds.height:window.innerHeight))};
 const observer=new IntersectionObserver(entries=>{entries.forEach(e=>{visible.set(e.target,e);if(!e.isIntersecting){const c=controllers.find(c=>target(c)===e.target);if(c)c.resetPause()}});if(!touch.matches||reduced.matches)return;
 if(active&&score(active)>=.15)return;
 const best=controllers.filter(c=>!c.paused&&score(c)>=.15).sort((a,b)=>score(b)-score(a))[0];if(best&&active!==best)start(best);else if(!best&&active)stop();
 },{threshold:[0,.05,.1,.15,.2,.3,.45,.65,.85,1]});controllers.forEach(c=>observer.observe(target(c)));
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
})();`;

const flightScript = `
(()=>{
 const hawk=document.querySelector('[data-flight]');
 if(!hawk)return;
 const bird=hawk.querySelector('svg'), wings=hawk.querySelector('[data-wings]');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const paths=[['-110%,100vh','105vw,-110%',48],['105vw,100vh','-110%,-110%',-48],['-110%,calc(50vh - 50%)','105vw,calc(50vh - 50%)',90],['105vw,calc(50vh - 50%)','-110%,calc(50vh - 50%)',-90]];
 let timer, animations=[], next=0, initial=true;
 function stop(){clearTimeout(timer);animations.forEach(a=>a.cancel());animations=[];hawk.style.opacity='0';}
 function schedule(ms){clearTimeout(timer);if(!document.hidden&&!reduced.matches)timer=setTimeout(fly,ms);}
 function fly(){if(document.hidden||reduced.matches)return;stop();const first=initial;initial=false;const [from,to,angle]=paths[next];next=(next+1)%paths.length;
 bird.style.transform=\`rotate(\${angle}deg)\`;
 animations=[hawk.animate([{transform:\`translate(\${from}) scale(.85)\`,opacity:0},{opacity:1,offset:.075},{transform:\`translate(\${to}) scale(1.12)\`,opacity:1,offset:.94},{transform:\`translate(\${to}) scale(1.12)\`,opacity:0}],{duration:3400,easing:'cubic-bezier(.48,.08,.65,.65)'}),wings.animate([{transform:'scaleY(1)'},{transform:'scaleY(.40)',offset:.22},{transform:'scaleY(1.08)',offset:.45},{transform:'scaleY(.94)',offset:.75},{transform:'scaleY(1)'}],{duration:480,iterations:8})];
 schedule(first?45000:10000);
 }
 function activity(){initial=false;stop();schedule(45000);}
 for(const event of ['pointerdown','pointermove','touchstart','touchmove','wheel','scroll','keydown','input','click'])window.addEventListener(event,activity,{passive:true,capture:true});
 document.addEventListener('visibilitychange',activity);window.addEventListener('blur',()=>{initial=false;stop()});window.addEventListener('focus',activity);reduced.addEventListener('change',activity);
 schedule(10000);
})();
`;

// ── Reusable pieces ──────────────────────────────────────────────────────────
// Empty containers are filled by the demo script (located via data-role)
const Journey = ({ label, addon }) => (
  <div data-role="journey" {...(addon ? { 'data-addon': addon } : {})} className="mt-auto rounded-panel border border-brand-line bg-brand-tint p-3">
    <div data-role="modes" className="mb-2 flex flex-wrap gap-1.5"></div>
    <div data-role="flow" className="grid grid-cols-4 gap-1.5"></div>
    {addon && <div data-role="visual" className="mt-3 grid gap-2 rounded-panel border border-line bg-surface p-3"></div>}
    <p data-role="hint" className="ui-hint min-h-[2.5rem]"></p>
    <button aria-label={'Play or pause ' + label + ' animation'} data-role="play" className="ui-btn !h-7" type="button">Play</button>
  </div>
);

function TekhawkLandingPage() {
  const pageRef = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showClientModal, setShowClientModal] = useState(false);
  const [isSendingEnquiry, setIsSendingEnquiry] = useState(false);
  const currentYear = new Date().getFullYear();

  const handleMenuToggle = () => setMenuOpen((open) => !open);

  const handleNavLinkClick = (event) => {
    if (event.target.closest('a')) setMenuOpen(false);
  };

  const handlePlanClick = () => {
    const interest = document.getElementById('interest');
    const message = document.getElementById('message');
    if (interest) interest.value = 'Product enquiry';
    if (message) message.value = 'I would like to know more about your Restaurant POS software, annual pricing and available business solutions.';
    setMenuOpen(false);
  };

  const handlePartnerClick = () => {
    const interest = document.getElementById('interest');
    if (interest) interest.value = 'Channel partnership enquiry';
  };

  const handleContactSubmit = async (event) => {
    event.preventDefault();
    if (isSendingEnquiry) return;

    const form = event.currentTarget;
    const values = new FormData(form);
    const templateParams = {
    to_email: 'biradarprajwal531@gmail.com',
    name: values.get('name'),
    from_name: values.get('name'),
    business: values.get('business'),
    business_name: values.get('business'),
    email: values.get('email'),
    from_email: values.get('email'),
    reply_to: values.get('email'),
    phone: values.get('phone') || 'Not provided',
    interest: values.get('interest'),
    enquiry: values.get('interest'),
    time: new Date().toLocaleString('en-IN'),
    message: values.get('message') || 'No additional message provided',
};

    const serviceId = import.meta.env.VITE_EMAILJS_SERVICE_ID;
    const templateId = import.meta.env.VITE_EMAILJS_TEMPLATE_ID;
    const publicKey = import.meta.env.VITE_EMAILJS_PUBLIC_KEY;

    if (!serviceId || !templateId || !publicKey) {
      window.alert('Email service is not configured. Please add the EmailJS service, template and public key to your environment variables.');
      return;
    }

    try {
      setIsSendingEnquiry(true);
      await emailjs.send(serviceId, templateId, templateParams, { publicKey });
      window.alert('Thank you! Your enquiry has been sent successfully.');
      form.reset();
    } catch (error) {
      console.error('EmailJS enquiry error:', error);
      window.alert('Sorry, we could not send your enquiry. Please try again or contact us by email.');
    } finally {
      setIsSendingEnquiry(false);
    }
  };

  useEffect(() => {
    document.title = 'TEKHAWK | Fly Beyond';
    let revealObserver;
    const reveal = (el) => el.classList.remove('opacity-0', 'translate-y-4');
    const revealElements = pageRef.current ? pageRef.current.querySelectorAll('[data-reveal]') : [];
    if ('IntersectionObserver' in window) {
      revealObserver = new IntersectionObserver((entries) => entries.forEach((entry) => {
        if (entry.isIntersecting) {
          reveal(entry.target);
          revealObserver.unobserve(entry.target);
        }
      }), { threshold: 0.08 });
      revealElements.forEach((element) => revealObserver.observe(element));
    } else {
      revealElements.forEach(reveal);
    }
    const runScript = (source) => {
      const script = document.createElement('script');
      script.textContent = source;
      document.body.appendChild(script);
      return script;
    };
    const demos = runScript(demoScript);
    const flight = runScript(flightScript);
    return () => {
      revealObserver?.disconnect();
      window.__tekhawkDemoCleanup?.();
      window.__tekhawkFlightCleanup?.();
      demos.remove();
      flight.remove();
    };
  }, []);

  return (
    <div ref={pageRef} className="min-h-screen bg-page font-sans text-ink">
      {/* ── Header ── */}
      <header className="sticky top-0 z-50 border-b border-line bg-surface/95 backdrop-blur">
        <div className={WRAP + ' relative flex h-16 items-center justify-between'}>
          <a aria-label="TEKHAWK home" href="#home" className="flex items-center">
            <img className="h-10 w-auto object-contain" alt="TEKHAWK" src={LOGO_SRC} />
          </a>
          <button
            aria-expanded={menuOpen}
            aria-label="Toggle navigation"
            className={'ui-btn !w-9 !px-0 md:hidden ' + (menuOpen ? '!bg-brand-soft' : '')}
            onClick={handleMenuToggle}
          >☰</button>
          <nav
            id="navlinks"
            onClick={handleNavLinkClick}
            className={
              (menuOpen ? 'flex' : 'hidden') +
              ' absolute left-0 right-0 top-full flex-col gap-1 border-b border-line bg-surface p-4 shadow-soft' +
              ' md:static md:flex md:flex-row md:items-center md:gap-1 md:border-0 md:bg-transparent md:p-0 md:shadow-none'
            }
          >
            <a className={NAV_LINK} href="#about">Our Story</a>
            <a className={NAV_LINK} href="#advantage">Why TEKHAWK</a>
            <a className={NAV_LINK} href="#products">Our Products</a>
            <a className={NAV_LINK} href="#partners">Channel Partners</a>
            <a className={BTN + ' !px-4 !py-2 md:ml-2'} href="#contact">Start a conversation</a>
            <button type="button" className={BTN_ALT + ' !px-4 !py-2'} onClick={() => { setShowClientModal(true); setMenuOpen(false); }}>Login</button>
          </nav>
        </div>
      </header>

      <main>
        {/* ── Hero ── */}
        <section id="home" className="bg-gradient-to-br from-brand-50 via-page to-brand-100 py-6 md:py-6">
          <div className={WRAP + ' grid items-center gap-12 lg:grid-cols-2'}>
            <div>
              <div className={EYEBROW}>TEKHAWK SOFTWARE SOLUTIONS</div>
              <h1 className="text-heading-xl text-ink md:text-[4.5rem] md:leading-none">
                Fly 
                <span className="block text-brand">Beyond.</span>
              </h1>
              <p className="mt-5 max-w-xl text-body-lg text-copy">Built with vision. Driven by precision. We transform everyday operations into opportunities for smarter decisions, greater efficiency and sustainable business growth.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a className={BTN} href="#about">Discover our story <span>↗</span></a>
                <a className={BTN_ALT} href="#products">Explore solutions <span>→</span></a>
              </div>
              <div className="mt-6  text-micro font-bold tracking-widest text-ink-faint">INSPIRED BY THE HAWK · BUILT FOR BUSINESS</div>
            </div>
            <div className="relative mx-auto w-full max-w-[560px]">
              <div className="rounded-card-lg bg-ink p-3 shadow-modal-lg">
                <div className="relative aspect-video overflow-hidden rounded-button bg-black">
                  <video
                    aria-label="TEKHAWK software demonstration"
                    autoPlay
                    muted
                    loop
                    playsInline
                    className="h-full w-full object-cover"
                    src={demoVideo.src}
                    poster={demoVideo.poster || undefined}
                  />
                  <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/10 to-transparent"></div>
                </div>
                <span aria-hidden="true" className="mx-auto mt-2 block h-1 w-1 rounded-badge bg-brand-300"></span>
              </div>
              <div aria-hidden="true" className="mx-auto h-5 w-20 bg-gradient-to-b from-line-strong to-line"></div>
              <div aria-hidden="true" className="mx-auto h-2 w-44 rounded-badge bg-line-strong"></div>
              <div aria-hidden="true" className="mx-auto mt-2 h-3 w-64 rounded-[50%] bg-ink/10 blur-md"></div>
            </div>
          </div>
          
        </section>

        {/* ── Our story ── */}
        <section id="about" className={SECTION}>
          <div className={WRAP + ' grid gap-10 lg:grid-cols-2'}>
            <div {...RV} className={REVEAL}>
              <div className={EYEBROW}>Our story</div>
              <h2 className={H2}>Inspired by the hawk.<br />Built around your ambition.</h2>
            </div>
            <div {...RV} className={REVEAL + ' space-y-4 ' + MUTED}>
              <p>Every business begins with a dream. Behind that dream are countless decisions, challenges and the ambition to achieve something greater.</p>
              <p>At TEKHAWK, we draw inspiration from the hawk — its extraordinary vision, unwavering focus, remarkable precision, ability to adapt and instinct to rise above.</p>
              <p>These qualities shape who we are, what we build and how we empower businesses.</p>
              <p><strong className="text-ink">Our purpose is simple: make technology meaningful.</strong></p>
              <p>We believe technology should simplify, not complicate. It should go beyond managing everyday operations to unlocking business potential, empowering intelligent decisions and creating new possibilities for growth.</p>
              <p>We build intelligent, accessible and practical software around real business needs, helping people spend less time managing complexity and more time pursuing their ambitions.</p>
              <p>Our vision is a future where every business, regardless of its size, has the clarity to see further, the confidence to act smarter and the capability to rise higher.</p>
              <div className="border-l-bar border-l-brand bg-brand-tint py-3 pl-4 text-body font-semibold text-brand-dark">Because your ambition deserves more than software. It deserves the freedom to Fly Beyond.</div>
            </div>
          </div>
        </section>

        {/* ── Why TEKHAWK ── */}
        <section id="advantage" className={SECTION + ' bg-surface'}>
          <div className={WRAP}>
            <div {...RV} className={REVEAL + ' mb-10 max-w-2xl'}>
              <div className={EYEBROW}>Why TEKHAWK</div>
              <h2 className={H2}>The Hawk Advantage.</h2>
              <p className={'mt-3 ' + MUTED}>Five strengths. One purpose: help you run your business with ease and grow with intelligence.</p>
            </div>
            <div className="grid gap-tiles sm:grid-cols-2 lg:grid-cols-3">
              {ADVANTAGES.map(([num, symbol, title, lead, text]) => (
                <article key={num} {...RV} className={REVEAL + ' ui-card p-5'}>
                  <div className="mb-4 h-1 w-10 rounded-badge bg-brand"></div>
                  <span className="text-micro font-bold tracking-widest text-ink-muted">{num}</span>
                  <div aria-hidden="true" className="my-2 text-3xl text-brand">{symbol}</div>
                  <h3 className="text-heading-sm text-brand-dark">{title}</h3>
                  <strong className="mt-1 block text-body-sm text-ink">{lead}</strong>
                  <p className="mt-2 text-body-sm text-copy">{text}</p>
                </article>
              ))}
            </div>
            <div {...RV} className={REVEAL + ' ui-panel mt-8 flex flex-col items-start justify-between gap-4 !p-6 md:flex-row md:items-center'}>
              <div>
                <h3 className="text-heading-sm text-brand-dark">Fewer clicks. Less effort. More time for your business.</h3>
                <p className="mt-1 text-body-sm text-copy">Simple ordering, straightforward billing and easy access to the information you need. That's how our hawk-inspired thinking becomes useful in everyday work.</p>
              </div>
              <a className={BTN_ALT + ' shrink-0'} href="#contact">See a demo ↗</a>
            </div>
          </div>
        </section>

        {/* ── Products ── */}
        <section id="products" className={SECTION}>
          <div className={WRAP}>
            <div {...RV} className={REVEAL + ' mb-10 max-w-2xl'}>
              <div className={EYEBROW}>Our Products</div>
              <h2 className={H2}>Different businesses. Different needs.</h2>
              <p className={'mt-3 ' + MUTED}>Explore our Restaurant POS software, designed around the way your business operates and serves customers.</p>
            </div>
            <div className="grid gap-tiles sm:grid-cols-2 lg:grid-cols-3">
              {PRODUCTS.map((p, i) => (
                <article key={p.name} {...RV} data-subplan="" data-plan-index={i} data-modes={p.modes} className={REVEAL + ' ui-card flex flex-col p-5'}>
                  <div className="text-micro font-bold tracking-widest text-ink-muted">{'POS ' + p.n + ' · RESTAURANT SOFTWARE'}</div>
                  <h3 className="my-2 text-center text-heading-md text-brand-dark">{p.name}</h3>
                  <ul className="mb-4 space-y-1.5 text-body-sm text-copy">
                    <li className={BULLET}><strong className="text-ink">Ideal for:</strong> {p.ideal}</li>
                    <li className={BULLET}><strong className="text-ink">Supports:</strong> {p.modes}</li>
                    <li className={BULLET}>Annual plan · 3 user slots</li>
                    <li className={BULLET}>Extend with Business Solutions</li>
                  </ul>
                  <Journey label={p.name.charAt(0) + p.name.slice(1).toLowerCase()} />
                </article>
              ))}
            </div>

            <div {...RV} className={REVEAL + ' mb-8 mt-16 max-w-2xl'}>
              <div className={EYEBROW}>Business Solutions</div>
              <h3 className="text-heading-md text-brand-dark">Beyond everyday operations.</h3>
              <p className={'mt-3 ' + MUTED}>Empower your business with intelligent solutions that bring operational excellence, deeper insights and greater possibilities for growth. Available separately through annual subscriptions.</p>
            </div>
            <div className="grid gap-tiles lg:grid-cols-3">
              {ADDONS.map((a) => (
                <article key={a.title} {...RV} data-addon-card="" className={REVEAL + ' ui-card flex flex-col p-6'}>
                  <div aria-hidden="true" className="mb-2 text-3xl text-brand">{a.icon}</div>
                  <h3 className="text-heading-sm text-brand-dark">{a.title}</h3>
                  <p className="mt-1 text-body-sm font-semibold text-ink">{a.lead}</p>
                  <div className="my-4 grid gap-3">
                    {a.benefits.map(([head, text]) => (
                      <div key={head}>
                        <strong className="text-body-sm text-brand-dark">{head}</strong>
                        <p className="text-body-sm text-copy">{text}</p>
                      </div>
                    ))}
                  </div>
                  <span className="ui-pill self-start">{a.tag}</span>
                  {a.note && <small className="mt-2 text-micro text-ink-muted">{a.note}</small>}
                  {a.journey && <div className="mt-4 flex flex-1 flex-col"><Journey label={a.label} addon={a.journey} /></div>}
                </article>
              ))}
            </div>
            <div {...RV} className={REVEAL + ' mt-10 text-center'}>
              <a className={BTN} data-plan="Product enquiry" href="#contact" onClick={handlePlanClick}>Request product details ↗</a>
            </div>
          </div>
        </section>

        {/* ── Partners ── */}
        <section id="partners" className={SECTION + ' bg-brand-900 text-white'}>
          <div className={WRAP + ' grid items-center gap-10 lg:grid-cols-2'}>
            <div {...RV} className={REVEAL}>
              <div className="mb-3 text-micro font-bold uppercase tracking-widest text-brand-300">Partner with TEKHAWK</div>
              <h2 className="text-heading-md text-white md:text-heading-lg">Grow together. Bring better software to more businesses.</h2>
              <p className="mb-6 mt-3 text-body text-brand-200">We welcome conversations with partners who understand local businesses and want to introduce practical software solutions to their customers.</p>
              <a className={BTN + ' !border-white !bg-white !text-brand-dark hover:!bg-brand-light'} href="#contact" onClick={handlePartnerClick}>Become a channel partner ↗</a>
              <p className="mt-4 text-ui-sm text-brand-200">For partnership enquiries, use the contact form below and select “Channel partnership enquiry.”</p>
            </div>
            <div {...RV} className={REVEAL + ' grid gap-3 sm:grid-cols-2'}>
              {PARTNERS.map(([title, text]) => (
                <div key={title} className="rounded-panel border border-white/10 bg-white/5 p-4">
                  <strong className="block text-body-sm text-white">{title}</strong>
                  <span className="mt-1 block text-ui text-brand-200">{text}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Contact ── */}
        <section id="contact" className={SECTION}>
          <div className={WRAP + ' grid gap-10 lg:grid-cols-2'}>
            <div {...RV} className={REVEAL}>
              <div className={EYEBROW}>Start a conversation</div>
              <h2 className={H2}>Tell us about your business.</h2>
              <p className={'mb-4 mt-3 ' + MUTED}>Whether you need restaurant software, want to explore our products or are interested in becoming a channel partner, we'd like to hear from you.</p>
              <p className="text-body font-bold text-ink">Let's build a better way to run and grow your business.</p>
            </div>
            <form {...RV} className={REVEAL + ' ui-panel grid gap-4 !p-6'} id="contactform" onSubmit={handleContactSubmit}>
              <div>
                <label className={LABEL} htmlFor="name">Your name</label>
                <input className={FIELD} autoComplete="name" id="name" name="name" required />
              </div>
              <div>
                <label className={LABEL} htmlFor="business">Business name</label>
                <input className={FIELD} autoComplete="organization" id="business" name="business" required />
              </div>
              <div>
                <label className={LABEL} htmlFor="email">Email</label>
                <input className={FIELD} autoComplete="email" id="email" name="email" required type="email" />
              </div>
              <div>
                <label className={LABEL} htmlFor="phone">Phone (optional)</label>
                <input className={FIELD} autoComplete="tel" id="phone" name="phone" />
              </div>
              <div>
                <label className={LABEL} htmlFor="interest">I'm interested in</label>
                <select className={FIELD} id="interest" name="interest">
                  <option>Restaurant POS demonstration</option>
                  <option>Business analytics</option>
                  <option>Product enquiry</option>
                  <option>Channel partnership enquiry</option>
                  <option>Other enquiry</option>
                </select>
              </div>
              <div>
                <label className={LABEL} htmlFor="message">Tell us a little more</label>
                <textarea className={TEXTAREA} id="message" name="message"></textarea>
              </div>
              <button className={BTN} type="submit" disabled={isSendingEnquiry}>{isSendingEnquiry ? 'Sending enquiry...' : 'Send enquiry ↗'}</button>
              <p className="ui-hint !m-0">Your enquiry will be sent securely by email. No details are stored on this website.</p>
            </form>
          </div>
        </section>
      </main>

      {/* ── Footer ── */}
      <footer className="border-t border-line bg-surface py-8">
        <div className={WRAP + ' flex flex-col items-center justify-between gap-4 md:flex-row'}>
          <img className="h-12 w-auto object-contain" alt="TEKHAWK hawk emblem" src={EMBLEM_SRC} />
          <small className="text-ui-sm text-ink-muted">© <span id="year">{currentYear}</span> TEKHAWK Software Solutions. All rights reserved.</small>
          <a href="#home" className="text-ui font-semibold text-brand-dark hover:text-brand">Back to top ↑</a>
        </div>
      </footer>

      {/* ── Hawk flight (animated by flightScript) ── */}
      <div data-flight="" aria-hidden="true" className="pointer-events-none fixed left-0 top-0 z-[900] w-24 opacity-0">
        <svg className="block w-full" viewBox="0 0 200 110" xmlns="http://www.w3.org/2000/svg">
          <g data-wings="" className="origin-center [transform-box:fill-box]" fill="#17131b">
            <path d="M101 59 Q69 19 5 7 L35 31 19 28 55 49 40 47 80 68Z"></path>
            <path d="M99 59 Q131 19 195 7 L165 31 181 28 145 49 160 47 120 68Z"></path>
            <path fill="#69258a" d="M39 38 80 61 88 65 70 45Z M161 38 120 61 112 65 130 45Z"></path>
          </g>
          <path fill="#17131b" d="M100 35 Q115 38 112 53 L108 72 120 98 100 90 80 98 92 72 88 53 Q85 38 100 35Z"></path>
          <path fill="#69258a" d="M100 34 106 40 100 47 94 40Z"></path>
        </svg>
      </div>

      <ClientIdModal open={showClientModal} onClose={() => setShowClientModal(false)} />
    </div>
  );
}

export default TekhawkLandingPage;