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

export const STOPPED = 'ठीक है, अब कोई संदेश नहीं आएगा। OK, you won’t get any more messages. Send "hi" to start again.';

export const MESSAGES = {
  Hindi: {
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
