/**
 * Every fixed message that we send on WhatsApp. A native speaker should read
 * the Hindi, Marathi and Gujarati before an owner sees them.
 * WhatsApp allows 20 characters on a button and 1,024 in the text above it.
 */

/** Sent before we know the owner's language, so it is in two. */
export const TIP = `नमस्ते! यह Ekatra का AI सहायक है।
Hello! This is Ekatra's AI helper.

आज की टिप: जब ग्राहक दाम पूछे, तो दाम के साथ यह भी लिखें कि उसमें क्या-क्या शामिल है। फिर एक सवाल पूछें, जैसे "कितने चाहिए?"
Today's tip: when a customer asks for a price, also say what it includes. Then ask one question, like "How many do you need?"

क्या आप कहीं अटके हैं? लिखकर या 30 सेकंड का वॉइस नोट भेजकर बताएं।
Are you stuck on anything? Tell me in a message, or in a voice note of up to 30 seconds.

(बंद करने के लिए STOP लिखें। Send STOP to end this.)`;

/** The first message when Mira can ring them. Also in two languages. */
export const START = `नमस्ते! आप कहां अटके हैं? एक लाइन में लिखें। हमारी AI सहायक मीरा आपको कॉल करके मदद करेगी।
Hello! What are you stuck on? Write it in one line, and Mira, our AI helper, will call you and help.

(बंद करने के लिए STOP लिखें। Send STOP to end this.)`;

/** On a number that also sends other things, like courses, STOP to Mira ends only Mira's part. */
export const MIRA_STOPPED = 'ठीक है, मीरा अब न कॉल करेगी, न संदेश भेजेगी। OK, Mira won’t call or message you. Write MIRA to start again.';

export const NOT_INDIAN = 'मीरा अभी सिर्फ़ भारतीय मोबाइल नंबर पर कॉल कर सकती है। For now, Mira can only call Indian mobile numbers.';

export const STOPPED = 'ठीक है, अब कोई संदेश नहीं आएगा। OK, you won’t get any more messages. Send "hi" to start again.';

export const MESSAGES = {
  Hindi: {
    locale: 'hi-IN',
    today: 'आज',
    tomorrow: 'कल',
    when: (problem) => `मैंने यह समझा: ${problem}\n\nमीरा, हमारी AI सहायक, आपको कॉल करके एक-एक कदम बताएगी। कब कॉल करे?`,
    whenOnly: 'मीरा, हमारी AI सहायक, आपको कॉल करके एक-एक कदम बताएगी। कब कॉल करे?',
    callNow: 'अभी कॉल करें',
    inAnHour: '1 घंटे बाद',
    otherTime: 'दूसरा समय',
    cancel: 'कॉल रद्द करें',
    askTime: 'किस समय कॉल करे? जैसे लिखें: शाम 6 बजे, या कल सुबह 11 बजे।',
    badTime: 'यह समय समझ में नहीं आया, या बहुत दूर है। अगले 20 घंटों में से कोई समय लिखें, या नीचे से चुनें।',
    booked: (time) => `ठीक है! मीरा आपको कॉल करेगी: ${time}।`,
    cancelled: 'कॉल रद्द हो गई। फिर ज़रूरत हो, तो यहां MIRA लिखें।',
    calling: 'मीरा अभी आपको कॉल कर रही है। कृपया फ़ोन उठाएं।',
    noAnswer: 'मीरा की आपसे बात नहीं हो पाई। फिर कब कॉल करे?',
    missed: 'माफ़ कीजिए, हम समय पर कॉल नहीं कर पाए। अब कब कॉल करें?',
    failed: 'माफ़ कीजिए, कॉल नहीं लग पाई। फिर कब कोशिश करें?',
    busy: 'अभी बहुत सारी कॉल चल रही हैं। थोड़ी देर बाद का समय चुनें।',
    noSteps: 'आपकी कॉल पूरी हुई, पर हम उसके कदम यहां नहीं लिख पाए। कुछ बाकी हो, तो MIRA लिखें।',
    cannotListen: 'यहां वॉइस नोट नहीं सुने जा सकते। कृपया एक लाइन में लिखें, या MIRA लिखकर कॉल मांगें।',
    againCall: 'कोई बात नहीं, फिर से कोशिश करते हैं। मीरा कब कॉल करे?',
    ready: (problem) => `मैंने यह समझा: ${problem}\n\nइस पर बात करते हैं। बटन दबाएं, और एक AI सहायक आपको एक-एक कदम बताएगा।`,
    button: 'कॉल शुरू करें',
    voiceNote: 'यह वॉइस नोट समझ में नहीं आया। कृपया 30 सेकंड से छोटा नोट भेजें, या लिखकर बताएं।',
    summary: (steps) => `आपकी कॉल का सार:\n\n${steps}`,
    check: 'क्या इससे आपका काम बन गया?',
    worked: 'हां, बन गया',
    stuck: 'अभी नहीं',
    workedReply: 'बहुत बढ़िया! फिर कहीं अटकें, तो यहीं लिखें या वॉइस नोट भेजें।',
    again: 'कोई बात नहीं, फिर से कोशिश करते हैं। बटन दबाएं, या लिखकर बताएं कि अब क्या दिक्कत है।',
  },
  Marathi: {
    locale: 'mr-IN',
    today: 'आज',
    tomorrow: 'उद्या',
    when: (problem) => `मला हे समजलं: ${problem}\n\nमीरा, आमची AI सहाय्यक, तुम्हाला कॉल करून एकेक पायरी सांगेल. कधी कॉल करू दे?`,
    whenOnly: 'मीरा, आमची AI सहाय्यक, तुम्हाला कॉल करून एकेक पायरी सांगेल. कधी कॉल करू दे?',
    callNow: 'आत्ता कॉल करा',
    inAnHour: '1 तासाने',
    otherTime: 'दुसरी वेळ',
    cancel: 'कॉल रद्द करा',
    askTime: 'किती वाजता कॉल करू दे? असं लिहा: संध्याकाळी 6 वाजता, किंवा उद्या सकाळी 11 वाजता.',
    badTime: 'ही वेळ समजली नाही, किंवा खूप लांबची आहे. पुढच्या 20 तासांतली वेळ लिहा, किंवा खालून निवडा.',
    booked: (time) => `ठीक आहे! मीरा तुम्हाला कॉल करेल: ${time}.`,
    cancelled: 'कॉल रद्द झाला. पुन्हा गरज लागली, तर इथे MIRA लिहा.',
    calling: 'मीरा तुम्हाला आत्ता कॉल करत आहे. कृपया फोन उचला.',
    noAnswer: 'मीराचं तुमच्याशी बोलणं झालं नाही. पुन्हा कधी कॉल करू दे?',
    missed: 'माफ करा, आम्ही वेळेवर कॉल करू शकलो नाही. आता कधी कॉल करू?',
    failed: 'माफ करा, कॉल लागला नाही. पुन्हा कधी प्रयत्न करू?',
    busy: 'सध्या खूप कॉल सुरू आहेत. थोड्या वेळानंतरची वेळ निवडा.',
    noSteps: 'तुमचा कॉल झाला, पण त्यातल्या पायऱ्या आम्ही इथे लिहू शकलो नाही. काही राहिलं असेल, तर MIRA लिहा.',
    cannotListen: 'मला इथे व्हॉइस नोट ऐकता येत नाही. कृपया एका ओळीत लिहा, किंवा MIRA लिहून कॉल मागा.',
    againCall: 'काही हरकत नाही, पुन्हा प्रयत्न करूया. मीराने कधी कॉल करावा?',
    ready: (problem) => `मला हे समजलं: ${problem}\n\nयावर बोलूया. बटण दाबा, आणि एक AI सहाय्यक तुम्हाला एकेक पायरी सांगेल.`,
    button: 'कॉल सुरू करा',
    voiceNote: 'हा व्हॉइस नोट मला समजला नाही. कृपया 30 सेकंदांपेक्षा लहान नोट पाठवा, किंवा लिहून सांगा.',
    summary: (steps) => `तुमच्या कॉलचा सारांश:\n\n${steps}`,
    check: 'यामुळे तुमचं काम झालं का?',
    worked: 'हो, झालं',
    stuck: 'अजून नाही',
    workedReply: 'छान! पुन्हा कुठे अडलात, तर इथेच लिहा किंवा व्हॉइस नोट पाठवा.',
    again: 'काही हरकत नाही, पुन्हा प्रयत्न करूया. बटण दाबा, किंवा आता काय अडचण आहे ते लिहून सांगा.',
  },
  Gujarati: {
    locale: 'gu-IN',
    today: 'આજે',
    tomorrow: 'કાલે',
    when: (problem) => `મને આ સમજાયું: ${problem}\n\nમીરા, અમારી AI સહાયક, તમને કૉલ કરીને એક-એક પગલું બતાવશે. ક્યારે કૉલ કરે?`,
    whenOnly: 'મીરા, અમારી AI સહાયક, તમને કૉલ કરીને એક-એક પગલું બતાવશે. ક્યારે કૉલ કરે?',
    callNow: 'હમણાં કૉલ કરો',
    inAnHour: '1 કલાક પછી',
    otherTime: 'બીજો સમય',
    cancel: 'કૉલ રદ કરો',
    askTime: 'કેટલા વાગ્યે કૉલ કરે? આમ લખો: સાંજે 6 વાગ્યે, અથવા કાલે સવારે 11 વાગ્યે.',
    badTime: 'આ સમય સમજાયો નહીં, અથવા બહુ દૂર છે. આગલા 20 કલાકમાંથી સમય લખો, અથવા નીચેથી પસંદ કરો.',
    booked: (time) => `સારું! મીરા તમને કૉલ કરશે: ${time}.`,
    cancelled: 'કૉલ રદ થયો. ફરી જરૂર પડે, તો અહીં MIRA લખો.',
    calling: 'મીરા તમને હમણાં કૉલ કરી રહી છે. કૃપા કરીને ફોન ઉપાડો.',
    noAnswer: 'મીરાની તમારી સાથે વાત થઈ શકી નહીં. ફરી ક્યારે કૉલ કરે?',
    missed: 'માફ કરશો, અમે સમયસર કૉલ કરી શક્યા નહીં. હવે ક્યારે કૉલ કરીએ?',
    failed: 'માફ કરશો, કૉલ લાગ્યો નહીં. ફરી ક્યારે પ્રયત્ન કરીએ?',
    busy: 'હમણાં ઘણા કૉલ ચાલી રહ્યા છે. થોડી વાર પછીનો સમય પસંદ કરો.',
    noSteps: 'તમારો કૉલ પૂરો થયો, પણ અમે તેનાં પગલાં અહીં લખી શક્યા નહીં. કંઈ બાકી હોય, તો MIRA લખો.',
    cannotListen: 'અહીં વૉઇસ નોટ સાંભળી શકાતી નથી. કૃપા કરીને એક લીટીમાં લખો, અથવા MIRA લખીને કૉલ માગો.',
    againCall: 'કંઈ વાંધો નહીં, ફરી પ્રયત્ન કરીએ. મીરા ક્યારે કૉલ કરે?',
    ready: (problem) => `મને આ સમજાયું: ${problem}\n\nચાલો આના પર વાત કરીએ. બટન દબાવો, અને એક AI સહાયક તમને એક-એક પગલું બતાવશે.`,
    button: 'કૉલ શરૂ કરો',
    voiceNote: 'આ વૉઇસ નોટ સમજાઈ નહીં. કૃપા કરીને 30 સેકન્ડથી નાની નોટ મોકલો, અથવા લખીને જણાવો.',
    summary: (steps) => `તમારા કૉલનો સાર:\n\n${steps}`,
    check: 'શું આનાથી તમારું કામ થઈ ગયું?',
    worked: 'હા, થઈ ગયું',
    stuck: 'હજી નહીં',
    workedReply: 'સરસ! ફરી ક્યાંય અટકો, તો અહીં લખો અથવા વૉઇસ નોટ મોકલો.',
    again: 'કંઈ વાંધો નહીં, ફરી પ્રયત્ન કરીએ. બટન દબાવો, અથવા હવે શું તકલીફ છે તે લખીને જણાવો.',
  },
  English: {
    locale: 'en-IN',
    today: 'today',
    tomorrow: 'tomorrow',
    when: (problem) => `Here's what I understood: ${problem}\n\nMira, our AI helper, will call you and take you through it one step at a time. When should she call?`,
    whenOnly: 'Mira, our AI helper, will call you and take you through it one step at a time. When should she call?',
    callNow: 'Call me now',
    inAnHour: 'In 1 hour',
    otherTime: 'Another time',
    cancel: 'Cancel the call',
    askTime: 'What time should she call? Write it like this: 6 PM, or tomorrow 11 AM.',
    badTime: 'I couldn’t read that time, or it’s too far away. Write a time in the next 20 hours, or pick one below.',
    booked: (time) => `Done! Mira will call you ${time}.`,
    cancelled: 'Your call is cancelled. If you need it again, write MIRA here.',
    calling: 'Mira is calling you now. Please pick up.',
    noAnswer: 'Mira didn’t get to talk to you. When should she try again?',
    missed: 'Sorry, we couldn’t call you on time. When should we call now?',
    failed: 'Sorry, the call didn’t go through. When should we try again?',
    busy: 'We have a lot of calls right now. Please pick a later time.',
    noSteps: 'Your call is done, but we couldn’t write its steps here. If anything is left, write MIRA.',
    cannotListen: 'I can’t listen to voice notes here. Please write it in one line, or write MIRA to get a call.',
    againCall: 'No problem, let’s try again. When should Mira call?',
    ready: (problem) => `Here's what I understood: ${problem}\n\nLet's talk it through. Tap the button, and an AI helper will take you through it one step at a time.`,
    button: 'Start the call',
    voiceNote: 'I couldn’t make out that voice note. Please send one under 30 seconds, or type your problem.',
    summary: (steps) => `From your call:\n\n${steps}`,
    check: 'Did that sort it out?',
    worked: 'Yes, it worked',
    stuck: 'Not yet',
    workedReply: 'Great! If you get stuck again, write to me here or send a voice note.',
    again: 'No problem, let’s try again. Tap the button, or tell me what’s still not working.',
  },
};
