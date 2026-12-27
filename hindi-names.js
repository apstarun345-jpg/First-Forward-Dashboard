// v3.125.1041 — text for the robot's natural Hindi voice: names and words written in English letters are turned into Hindi letters
// (the voice reads "Vikas" as an English word otherwise), figures lose their commas, and the speaker (a woman) speaks as a woman.
const pairs = (s) => Object.fromEntries(s.trim().split(/\s+/).map((x) => x.split(':')));
/** Names and words that the letter rules below would not get right. */
const WORDS = pairs(`
aadil:आदिल aakash:आकाश aarti:आरती aarav:आरव abdul:अब्दुल abhay:अभय abhinav:अभिनव abhishek:अभिषेक aditya:आदित्य agarwal:अग्रवाल aggarwal:अग्रवाल agrawal:अग्रवाल ahmad:अहमद ahmed:अहमद ahirwar:अहिरवार ajay:अजय ajit:अजीत ajeet:अजीत akash:आकाश akhilesh:अखिलेश akhtar:अख़्तर akram:अकरम akshay:अक्षय alam:आलम ali:अली alok:आलोक aman:अमन amar:अमर amir:आमिर amit:अमित amrit:अमृत anand:आनंद anil:अनिल anita:अनीता anjali:अंजलि ankit:अंकित ankita:अंकिता ankur:अंकुर ansari:अंसारी anuj:अनुज anup:अनूप anoop:अनूप anurag:अनुराग anwar:अनवर arjun:अर्जुन arun:अरुण arvind:अरविंद arora:अरोड़ा arya:आर्या asha:आशा ashish:आशीष ashok:अशोक ashutosh:आशुतोष ashwani:अश्वनी aslam:असलम asif:आसिफ़ atul:अतुल avinash:अविनाश ayush:आयुष azad:आज़ाद
babu:बाबू babita:बबीता badal:बादल bagga:बग्गा bahadur:बहादुर bajaj:बजाज bajrang:बजरंग baldev:बलदेव balram:बलराम bansal:बंसल banti:बंटी bunty:बंटी barman:बर्मन bano:बानो bhai:भाई bhagat:भगत bhagwan:भगवान bharat:भारत bharti:भारती bhati:भाटी bhatt:भट्ट bhavesh:भावेश bhanu:भानु bhupendra:भूपेंद्र bhushan:भूषण bihari:बिहारी birendra:बीरेंद्र bisht:बिष्ट brijesh:बृजेश
chand:चंद chandan:चंदन chandra:चंद्र chauhan:चौहान chouhan:चौहान chaudhary:चौधरी choudhary:चौधरी chaudhari:चौधरी chaurasia:चौरसिया chaurasiya:चौरसिया chetan:चेतन chhotu:छोटू chirag:चिराग
das:दास dass:दास dalal:दलाल dayal:दयाल deepak:दीपक deepika:दीपिका deep:दीप dev:देव devendra:देवेंद्र devi:देवी dharmendra:धर्मेंद्र dharmendar:धर्मेंद्र dheeraj:धीरज dhiraj:धीरज dilip:दिलीप dileep:दिलीप dinesh:दिनेश dipak:दीपक divya:दिव्या dubey:दुबे durgesh:दुर्गेश durga:दुर्गा dutta:दत्ता dutt:दत्त dwivedi:द्विवेदी
faizan:फ़ैज़ान faisal:फ़ैसल farhan:फ़रहान farooq:फ़ारूक़ firoz:फ़िरोज़ gajendra:गजेंद्र ganesh:गणेश ganpat:गणपत gaurav:गौरव gautam:गौतम geeta:गीता girish:गिरीश gopal:गोपाल govind:गोविंद guddu:गुड्डू gulshan:गुलशन gupta:गुप्ता gurjar:गुर्जर gurpreet:गुरप्रीत gyan:ज्ञान
hanuman:हनुमान hari:हरि harish:हरीश harsh:हर्ष harshit:हर्षित hasan:हसन hassan:हसन hemant:हेमंत himanshu:हिमांशु hitesh:हितेश hussain:हुसैन husain:हुसैन imran:इमरान inder:इंदर indra:इंद्र iqbal:इक़बाल irfan:इरफ़ान ishwar:ईश्वर islam:इस्लाम
jagdish:जगदीश jai:जय jain:जैन jaiswal:जायसवाल jayesh:जयेश jat:जाट jatin:जतिन javed:जावेद jay:जय jeet:जीत jha:झा jitendra:जितेंद्र jitender:जितेंदर jogendra:जोगेंद्र joshi:जोशी jyoti:ज्योति
kailash:कैलाश kalu:कालू kamal:कमल kamlesh:कमलेश kanhaiya:कन्हैया kanwar:कंवर kapil:कपिल karan:करण kartik:कार्तिक kashyap:कश्यप kaur:कौर kavita:कविता keshav:केशव khan:ख़ान khatri:खत्री khushi:ख़ुशी kiran:किरण kishan:किशन kishor:किशोर kishore:किशोर komal:कोमल krishna:कृष्णा krishan:कृष्ण kuldeep:कुलदीप kumar:कुमार kumari:कुमारी kunal:कुणाल kushwaha:कुशवाहा kushwah:कुशवाह
lakhan:लखन lakshman:लक्ष्मण laxman:लक्ष्मण lakshmi:लक्ष्मी laxmi:लक्ष्मी lal:लाल lalit:ललित lata:लता lodhi:लोधी lokesh:लोकेश madan:मदन madhav:माधव mahajan:महाजन mahendra:महेंद्र mahender:महेंदर mahesh:महेश mahto:महतो malik:मलिक mamta:ममता mandal:मंडल mangal:मंगल manish:मनीष manisha:मनीषा manjeet:मंजीत manjit:मंजीत manju:मंजू manoj:मनोज mansoor:मंसूर maurya:मौर्य mayank:मयंक md:मोहम्मद meena:मीणा mehta:मेहता mehra:मेहरा mishra:मिश्रा mithun:मिथुन mittal:मित्तल mohammad:मोहम्मद mohammed:मोहम्मद mohd:मोहम्मद mohan:मोहन mohit:मोहित mohsin:मोहसिन monu:मोनू mukesh:मुकेश mukul:मुकुल munna:मुन्ना muskan:मुस्कान
nadeem:नदीम nagar:नागर naresh:नरेश narayan:नारायण narendra:नरेंद्र narender:नरेंदर naveen:नवीन navin:नवीन nand:नंद nazim:नाज़िम neelam:नीलम neeraj:नीरज neha:नेहा nikhil:निखिल nilesh:नीलेश niraj:नीरज nirmal:निर्मल nisha:निशा nishant:निशांत nitesh:नितेश nitin:नितिन om:ओम omkar:ओंकार omprakash:ओमप्रकाश
pal:पाल pandey:पांडे pandit:पंडित pankaj:पंकज panwar:पंवार paramjeet:परमजीत parmar:परमार parveen:परवीन parvesh:परवेश patel:पटेल pathak:पाठक patil:पाटिल pawan:पवन pavan:पवन pintu:पिंटू piyush:पीयूष pooja:पूजा puja:पूजा poonam:पूनम prabhat:प्रभात pradeep:प्रदीप pradip:प्रदीप prajapati:प्रजापति prakash:प्रकाश pramod:प्रमोद pranav:प्रणव prasad:प्रसाद prashant:प्रशांत pratap:प्रताप prateek:प्रतीक praveen:प्रवीण pravin:प्रवीण preeti:प्रीति prem:प्रेम prince:प्रिंस priya:प्रिया priyanka:प्रियंका punit:पुनीत puneet:पुनीत pushpendra:पुष्पेंद्र
raghav:राघव rahul:राहुल rai:राय raj:राज raja:राजा rajan:राजन rajat:रजत rajeev:राजीव rajendra:राजेंद्र rajender:राजेंदर rajesh:राजेश rajiv:राजीव rajkumar:राजकुमार rajni:रजनी rajput:राजपूत raju:राजू rakesh:राकेश ram:राम rama:रमा raman:रमन rambabu:रामबाबू ramesh:रमेश ramkumar:रामकुमार ranjan:रंजन ranjeet:रंजीत ranjit:रंजीत rana:राणा rani:रानी rao:राव rashid:राशिद rathod:राठौड़ rathore:राठौर rathor:राठौर ravi:रवि ravindra:रविंद्र ravinder:रविंदर rawat:रावत reena:रीना rehman:रहमान rekha:रेखा rinku:रिंकू ritesh:रितेश ritik:ऋतिक rohan:रोहन rohit:रोहित roshan:रोशन roy:रॉय
sachin:सचिन sadhna:साधना saddam:सद्दाम sagar:सागर sahil:साहिल sahu:साहू saif:सैफ़ saini:सैनी salman:सलमान sameer:समीर samir:समीर sandeep:संदीप sandip:संदीप sangeeta:संगीता sangita:संगीता sanjay:संजय sanjeev:संजीव sanjiv:संजीव santosh:संतोष sarita:सरिता saroj:सरोज satish:सतीश satya:सत्य satyam:सत्यम satyendra:सत्येंद्र satpal:सतपाल saurabh:सौरभ sourabh:सौरभ savita:सविता saxena:सक्सेना sen:सेन shahid:शाहिद shah:शाह shailendra:शैलेंद्र shailesh:शैलेश shaikh:शेख़ sheikh:शेख़ shakti:शक्ति shankar:शंकर sharma:शर्मा sharad:शरद shashi:शशि shekhar:शेखर shiv:शिव shiva:शिवा shivam:शिवम shri:श्री shree:श्री shrivastava:श्रीवास्तव srivastava:श्रीवास्तव shubham:शुभम shukla:शुक्ला shyam:श्याम siddharth:सिद्धार्थ sikarwar:सिकरवार singh:सिंह sinha:सिन्हा sita:सीता solanki:सोलंकी soni:सोनी sonu:सोनू sourav:सौरव subhash:सुभाष sudhir:सुधीर sudheer:सुधीर sujeet:सुजीत sultan:सुल्तान suman:सुमन sumit:सुमित sunil:सुनील suneel:सुनील sunita:सुनीता suraj:सूरज surendra:सुरेंद्र surender:सुरेंदर suresh:सुरेश surya:सूर्या sushil:सुशील sushma:सुषमा
tanwar:तंवर tarun:तरुण tejas:तेजस thakur:ठाकुर tiwari:तिवारी tomar:तोमर tripathi:त्रिपाठी tushar:तुषार tyagi:त्यागी uday:उदय umesh:उमेश upadhyay:उपाध्याय usha:उषा vaibhav:वैभव varma:वर्मा verma:वर्मा varsha:वर्षा varun:वरुण veer:वीर vijay:विजय vikas:विकास vikash:विकास vikram:विक्रम vikrant:विक्रांत vinay:विनय vinod:विनोद vipin:विपिन virendra:वीरेंद्र virender:वीरेंदर vishal:विशाल vishnu:विष्णु vishwakarma:विश्वकर्मा vivek:विवेक vyas:व्यास wasim:वसीम yadav:यादव yash:यश yogendra:योगेंद्र yogesh:योगेश yogi:योगी zakir:ज़ाकिर
a:ए an:एन the:द and:और of:ऑफ़ for:फ़ॉर in:इन new:न्यू old:ओल्ड sir:सर madam:मैडम mr:मिस्टर mrs:मिसेज़ tag:टैग tags:टैग्स fastag:फ़ास्टैग agent:एजेंट agents:एजेंट्स team:टीम stock:स्टॉक online:ऑनलाइन offline:ऑफ़लाइन login:लॉगिन mobile:मोबाइल address:ऐड्रेस number:नंबर report:रिपोर्ट request:रिक्वेस्ट dispatch:डिस्पैच high:हाई medium:मीडियम low:लो priority:प्रायोरिटी master:मास्टर sheet:शीट data:डेटा site:साइट class:क्लास direct:डायरेक्ट commission:कमीशन chassis:चेसिस barcode:बारकोड bio:बायो kit:किट total:टोटल live:लाइव link:लिंक first:फ़र्स्ट forward:फ़ॉरवर्ड partner:पार्टनर dashboard:डैशबोर्ड apnapayment:अपनापेमेंट jarvis:जार्विस james:जेम्स
motor:मोटर motors:मोटर्स auto:ऑटो automobile:ऑटोमोबाइल automobiles:ऑटोमोबाइल्स enterprise:एंटरप्राइज़ enterprises:एंटरप्राइज़ेज़ service:सर्विस services:सर्विसेज़ center:सेंटर centre:सेंटर trader:ट्रेडर traders:ट्रेडर्स trading:ट्रेडिंग transport:ट्रांसपोर्ट transports:ट्रांसपोर्ट्स logistics:लॉजिस्टिक्स travels:ट्रैवल्स travel:ट्रैवल store:स्टोर stores:स्टोर्स shop:शॉप point:पॉइंट digital:डिजिटल communication:कम्युनिकेशन communications:कम्युनिकेशंस solution:सॉल्यूशन solutions:सॉल्यूशंस group:ग्रुप company:कंपनी pvt:प्राइवेट private:प्राइवेट ltd:लिमिटेड limited:लिमिटेड insurance:इंश्योरेंस finance:फ़ाइनेंस bank:बैंक toll:टोल plaza:प्लाज़ा highway:हाईवे car:कार cars:कार्स truck:ट्रक cyber:साइबर cafe:कैफ़े office:ऑफ़िस tech:टेक technologies:टेक्नोलॉजीज़ technology:टेक्नोलॉजी associates:एसोसिएट्स brothers:ब्रदर्स sons:संस photo:फ़ोटो studio:स्टूडियो printer:प्रिंटर computer:कंप्यूटर computers:कंप्यूटर्स
niwas:निवास nivas:निवास sukh:सुख nath:नाथ kant:कांत jag:जग dharam:धरम dharm:धर्म sant:संत gopi:गोपी tika:टीका ghan:घन nandan:नंदन lok:लोक bhim:भीम bheem:भीम mahaveer:महावीर mahavir:महावीर wati:वती vati:वती lucky:लकी vicky:विक्की sunny:सनी rocky:रॉकी shalini:शालिनी tanisha:तनीषा pushpa:पुष्पा mukhtar:मुख़्तार shabana:शबाना salim:सलीम saleem:सलीम karim:करीम rahim:रहीम nasir:नासिर naseem:नसीम shakeel:शकील shakil:शकील aamir:आमिर ayaan:अयान ayan:अयान ansh:अंश dev:देव garg:गर्ग goyal:गोयल gill:गिल sidhu:सिद्धू dhillon:ढिल्लों rajbhar:राजभर bind:बिंद nishad:निषाद paswan:पासवान rajak:रजक soren:सोरेन mondal:मंडल ghosh:घोष biswas:बिस्वास reddy:रेड्डी naidu:नायडू nair:नायर iyer:अय्यर shetty:शेट्टी pawar:पवार jadhav:जाधव shinde:शिंदे more:मोरे gaikwad:गायकवाड़ deshmukh:देशमुख kulkarni:कुलकर्णी parihar:परिहार bhadoria:भदौरिया bhadauria:भदौरिया sengar:सेंगर chandel:चंदेल baghel:बघेल lodha:लोढ़ा meghwal:मेघवाल bairwa:बैरवा jangid:जांगिड़ kumawat:कुमावत prajapat:प्रजापत shekhawat:शेखावत
delhi:दिल्ली noida:नोएडा gurgaon:गुड़गाँव gurugram:गुरुग्राम ghaziabad:ग़ाज़ियाबाद faridabad:फ़रीदाबाद jaipur:जयपुर ajmer:अजमेर jodhpur:जोधपुर udaipur:उदयपुर kota:कोटा bikaner:बीकानेर agra:आगरा mathura:मथुरा lucknow:लखनऊ kanpur:कानपुर varanasi:वाराणसी patna:पटना gwalior:ग्वालियर indore:इंदौर bhopal:भोपाल mumbai:मुंबई pune:पुणे nagpur:नागपुर nashik:नासिक surat:सूरत ahmedabad:अहमदाबाद rajkot:राजकोट haryana:हरियाणा punjab:पंजाब rajasthan:राजस्थान gujarat:गुजरात bihar:बिहार maharashtra:महाराष्ट्र
`);
const LETTER = { a: 'ए', b: 'बी', c: 'सी', d: 'डी', e: 'ई', f: 'एफ़', g: 'जी', h: 'एच', i: 'आई', j: 'जे', k: 'के', l: 'एल', m: 'एम', n: 'एन', o: 'ओ', p: 'पी', q: 'क्यू', r: 'आर', s: 'एस', t: 'टी', u: 'यू', v: 'वी', w: 'डब्ल्यू', x: 'एक्स', y: 'वाई', z: 'ज़ेड' };
const CONS = [['chh', 'छ'], ['ksh', 'क्ष'], ['sh', 'श'], ['ch', 'च'], ['kh', 'ख'], ['gh', 'घ'], ['jh', 'झ'], ['th', 'थ'], ['dh', 'ध'], ['ph', 'फ'], ['bh', 'भ'], ['ck', 'क'], ['k', 'क'], ['g', 'ग'], ['c', 'क'], ['j', 'ज'], ['t', 'त'], ['d', 'द'], ['n', 'न'], ['p', 'प'], ['b', 'ब'], ['m', 'म'], ['y', 'य'], ['r', 'र'], ['l', 'ल'], ['v', 'व'], ['w', 'व'], ['s', 'स'], ['h', 'ह'], ['z', 'ज़'], ['f', 'फ़'], ['q', 'क'], ['x', 'क्स']];
const VOW = [['aa', 'आ', 'ा'], ['ai', 'ऐ', 'ै'], ['au', 'औ', 'ौ'], ['ou', 'औ', 'ौ'], ['ee', 'ई', 'ी'], ['ea', 'ई', 'ी'], ['ii', 'ई', 'ी'], ['oo', 'ऊ', 'ू'], ['uu', 'ऊ', 'ू'], ['a', 'अ', ''], ['i', 'इ', 'ि'], ['u', 'उ', 'ु'], ['e', 'ए', 'े'], ['o', 'ओ', 'ो']];
/** One word in English letters by rule: "Bhupesh" → "भुपेश". */
function byRule(w) {
  let out = '', i = 0, held = false;   // held = the last sign is a consonant without its vowel yet
  while (i < w.length) {
    const v = VOW.find((x) => w.startsWith(x[0], i));
    if (v) {
      const end = i + v[0].length >= w.length; let full = v[1], sign = v[2];
      if (end && w.length > 2) { if (v[0] === 'a') { full = 'आ'; sign = 'ा'; } if (v[0] === 'i') { full = 'ई'; sign = 'ी'; } if (v[0] === 'u') { full = 'ऊ'; sign = 'ू'; } }
      out += held ? sign : full; held = false; i += v[0].length; continue;
    }
    if (w[i] === 'y' && i === w.length - 1 && held) { out += 'ी'; held = false; i++; continue; }
    const c = CONS.find((x) => w.startsWith(x[0], i));
    if (!c) { i++; continue; }
    // "nd", "nk", "mp" … → a dot over the letter before
    if (i > 0 && !held && (c[0] === 'n' || c[0] === 'm') && /^[kgcjtdpbs]/.test(w.slice(i + 1)) && out) { out += 'ं'; i++; continue; }
    const twice = w[i] === w[i + 1] && c[0].length === 1;
    if (held) out += '्';
    out += twice ? `${c[1]}्${c[1]}` : c[1]; held = true; i += twice ? 2 : c[0].length;
  }
  return out;
}
/** The usual second halves of Indian names: Dharam·pal, Tika·ram, Lok·endra … */
const TAILS = pairs('ram:राम pal:पाल raj:राज jeet:जीत jit:जीत nath:नाथ endra:ेंद्र ender:ेंदर inder:िंदर indra:िंद्र kant:कांत chand:चंद veer:वीर vir:वीर bir:बीर das:दास lal:लाल wati:वती vati:वती deep:दीप dip:दीप mohan:मोहन kumar:कुमार niwas:निवास nivas:निवास shyam:श्याम kishor:किशोर kishore:किशोर dev:देव pur:पुर nagar:नगर garh:गढ़ wal:वाल prasad:प्रसाद prakash:प्रकाश singh:सिंह bai:बाई bhai:भाई ben:बेन deen:दीन uddin:ुद्दीन pratap:प्रताप esh:ेश');
const TAIL_LIST = Object.keys(TAILS).sort((a, b) => b.length - a.length);
function compound(w) {
  for (const t of TAIL_LIST) {
    const head = w.slice(0, -t.length); if (head.length < 2 || !w.endsWith(t) || !/[aeiouy]/.test(head)) continue;
    const first = Object.hasOwn(WORDS, head) ? WORDS[head] : byRule(`${head}\u0000`), sign = /^[\u093e-\u094c]/.test(TAILS[t]);
    if (sign && !/[^aeiou]$/.test(head)) continue;
    return first + TAILS[t];
  }
  for (let i = w.length - 3; i >= 3; i--) { const a = w.slice(0, i), b = w.slice(i); if (Object.hasOwn(WORDS, a) && Object.hasOwn(WORDS, b)) return WORDS[a] + WORDS[b]; }
  return '';
}
const SPELL = new Set(['rto', 'idfc', 'nhai', 'npci', 'otp', 'eir', 'upi', 'atm', 'cce', 'icici', 'sbi', 'id', 'csv', 'pdf', 'api']);
export function nameInHindi(word) {
  const w = String(word || '').toLowerCase();
  if (Object.hasOwn(WORDS, w)) return WORDS[w];
  if (w.length === 1 || SPELL.has(w) || !/[aeiouy]/.test(w)) return [...w].map((c) => LETTER[c] || '').join(' ');
  return compound(w) || byRule(w);
}
/** The line as the voice gets it. */
export function forVoice(text) {
  let t = String(text || '').normalize('NFC').replace(/[<>⟪⟫*_`#|]/g, ' ');
  t = t.replace(/(\d),(?=\d{2,3}(?:\D|$)|\d{2},)/g, '$1').replace(/₹\s?(\d[\d.]*)/g, '$1 रुपये').replace(/&/g, ' और ');
  t = t.replace(/(^|[^\d.])(\d{6,})(?![\d.])/g, (m, a, n) => (n.length > 7 ? a + n.split('').join(' ') : m));   // a mobile number or barcode: figure by figure
  t = t.replace(/[A-Za-z]+/g, (w) => (/^[A-Z]{2,3}$/.test(w) && !Object.hasOwn(WORDS, w.toLowerCase()) ? nameInHindiLetters(w) : nameInHindi(w)));
  t = t.replace(/ता (हूँ|हूं)/g, 'ती $1').replace(/रहा (हूँ|हूं)/g, 'रही $1').replace(/गया (हूँ|हूं)/g, 'गई $1').replace(/(ूँ|ूं)गा(?![\u0900-\u0963])/g, '$1गी');
  return t.replace(/\s+/g, ' ').trim();
}
const nameInHindiLetters = (w) => [...w.toLowerCase()].map((c) => LETTER[c]).join(' ');
