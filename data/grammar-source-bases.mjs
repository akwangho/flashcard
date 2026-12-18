// Canonical grammar bases for the 文法句型轉換 worksheet.
//
// Every base is a NEW short sentence recombined from two live 單字庫 rows.
// Design rules (v11):
//   1. Each visible sentence uses at most 8 words and one simple clause.
//   2. No vocabulary marked "要會認" (單字庫 column A = -1) may appear.
//   3. Each base draws vocabulary from both of its two source rows.
//   4. No base sentence may equal a live 單字庫 sentence.
//   5. A fill-in blank always sits on the MAIN VERB of the sentence; auxiliary
//      verbs (do/does) are printed so the learner only fills the main verb.
//   6. Every fill-in answer is the complete correct English sentence.
//
// The builders below derive the repetitive prompt fields so that every base
// stays internally consistent (present / fill / tense / WH).

function buildBe(spec) {
  const { id, rows, image, present, zh, be, past, pastZh, future, futureZh, wh, whZh } = spec;
  const marker = ` ${be} `;
  const beIndex = present.indexOf(marker);
  if (beIndex < 0) throw new Error(`${id}: BE verb "${be}" not found in present sentence`);
  const subject = present.slice(0, beIndex).trim();
  const rest = present.slice(beIndex + marker.length).trim();
  const questionBlank = be.charAt(0).toUpperCase() + be.slice(1);
  const questionSubject = subject.charAt(0).toLowerCase() + subject.slice(1);
  const questionAnswer = `${questionBlank} ${questionSubject} ${rest}`
    .replace(/\s+/g, ' ')
    .replace(/\.$/, '?');
  const formPrompt = present.replace(new RegExp(`\\b${be}\\b`), '___') + ` (${zh}).`;
  // 疑問句也只挖掉 BE 動詞，其餘英文字全部完整呈現。
  const questionPrompt = `___ ${questionSubject} ${rest.replace(/\.$/, '')}?` + ` (${zh}嗎？).`;

  return {
    family: 'be',
    id,
    sourceRows: rows.slice(),
    imageRow: image,
    present,
    zh,
    formPrompt,
    formBlank: be,
    formAnswer: present,
    questionZh: `${zh}嗎？`,
    // BE 動詞本身就是這句的主要動詞，所以空格落在 BE 動詞上。
    questionPrompt,
    questionAnswer,
    questionBlank,
    pastAnswer: past,
    pastZh,
    futureAnswer: future,
    futureZh,
    whQuestion: wh,
    whZh
  };
}

function buildDo(spec) {
  const {
    id, rows, image, present, subj, vbase, v3, rest, aux,
    zh, negativeZh, be, ving, continuous, continuousZh, future, futureZh, wh, whZh
  } = spec;

  if (`${subj} ${v3} ${rest}`.replace(/\s+/g, ' ').trim() !== present.replace(/\.$/, '').trim()) {
    throw new Error(`${id}: subject/verb/rest do not rebuild the present sentence`);
  }

  return {
    family: 'do',
    id,
    sourceRows: rows.slice(),
    imageRow: image,
    present,
    zh,
    // 只有主要動詞被挖空，其餘英文字全部完整呈現。
    formPrompt: `${subj} ___ ${rest.replace(/\.$/, '')}. (${zh}).`,
    formBlank: v3,
    formAnswer: present,
    negativeZh,
    // 否定句的空格連同助動詞 do/does 與 not 一起挖空，
    // 學生要自己填出「does not + 主要動詞原形」。
    negativePrompt: `${subj} ___ ${rest.replace(/\.$/, '')}. (${negativeZh}).`,
    negativeAnswer: `${subj} ${aux} not ${vbase} ${rest}.`,
    negativeBlank: `${aux} not ${vbase}`,
    continuousAnswer: continuous,
    continuousZh,
    futureAnswer: future,
    futureZh,
    whQuestion: wh,
    whZh
  };
}

const beBase = (spec) => buildBe(spec);
const doBase = (spec) => buildDo(spec);

export const BE_BASES = [
  beBase({
    id: 'be-01', rows: [225, 215], image: 225,
    present: 'The sun is bright over the trees.', zh: '太陽在樹林上方很亮', be: 'is',
    past: 'The sun was bright over the trees yesterday.', pastZh: '昨天太陽在樹林上方很亮',
    future: 'The sun will be bright over the trees tomorrow.', futureZh: '明天太陽會在樹林上方很亮',
    wh: 'What is bright over the trees?', whZh: '樹林上方什麼很亮？'
  }),
  beBase({
    id: 'be-02', rows: [235, 236], image: 235,
    present: 'Eating fruit is good for our body.', zh: '吃水果對我們的身體有益', be: 'is',
    past: 'Eating fruit was good for our body yesterday.', pastZh: '昨天吃水果對我們的身體有益',
    future: 'Eating fruit will be good for our body tomorrow.', futureZh: '明天吃水果會對我們的身體有益',
    wh: 'What is good for our body?', whZh: '什麼對我們的身體有益？'
  }),
  beBase({
    id: 'be-03', rows: [266, 270], image: 266,
    present: "My brother's hair is long.", zh: '我哥哥的頭髮很長', be: 'is',
    past: "My brother's hair was long yesterday.", pastZh: '昨天我哥哥的頭髮很長',
    future: "My brother's hair will be long tomorrow.", futureZh: '明天我哥哥的頭髮會很長',
    wh: "How long is my brother's hair?", whZh: '我哥哥的頭髮有多長？'
  }),
  beBase({
    id: 'be-04', rows: [268, 225], image: 268,
    present: 'The sun is bright in summer.', zh: '夏天的太陽很亮', be: 'is',
    past: 'The sun was bright in summer last year.', pastZh: '去年夏天太陽很亮',
    future: 'The sun will be bright in summer next year.', futureZh: '明年夏天太陽會很亮',
    wh: 'When is the sun bright?', whZh: '太陽什麼時候很亮？'
  }),
  beBase({
    id: 'be-05', rows: [269, 239], image: 269,
    present: 'My paper is as thin as my fist.', zh: '我的紙跟我的拳頭一樣薄', be: 'is',
    past: 'My paper was as thin as my fist yesterday.', pastZh: '昨天我的紙跟我的拳頭一樣薄',
    future: 'My paper will be as thin as my fist tomorrow.', futureZh: '明天我的紙會跟我的拳頭一樣薄',
    wh: 'How thin is my paper?', whZh: '我的紙有多薄？'
  }),
  beBase({
    id: 'be-06', rows: [240, 242], image: 240,
    present: 'The apples are on sale.', zh: '蘋果正在特價', be: 'are',
    past: 'The apples were on sale yesterday.', pastZh: '昨天蘋果在特價',
    future: 'The apples will be on sale tomorrow.', futureZh: '明天蘋果會在特價',
    wh: 'What are on sale?', whZh: '什麼正在特價？'
  }),
  beBase({
    id: 'be-07', rows: [241, 260], image: 241,
    present: 'These books are free for students.', zh: '這些書對學生是免費的', be: 'are',
    past: 'These books were free for students yesterday.', pastZh: '昨天這些書對學生是免費的',
    future: 'These books will be free for students tomorrow.', futureZh: '明天這些書會對學生免費',
    wh: 'What are free for students?', whZh: '什麼對學生是免費的？'
  }),
  beBase({
    id: 'be-08', rows: [1180, 1206], image: 1180,
    present: 'My plate is in the oven.', zh: '我的盤子在烤箱裡', be: 'is',
    past: 'My plate was in the oven yesterday.', pastZh: '昨天我的盤子在烤箱裡',
    future: 'My plate will be in the oven tomorrow.', futureZh: '明天我的盤子會在烤箱裡',
    wh: 'Where is my plate?', whZh: '我的盤子在哪裡？'
  }),
  beBase({
    id: 'be-09', rows: [1182, 1184], image: 1182,
    present: 'The soup is in the basket.', zh: '湯在籃子裡', be: 'is',
    past: 'The soup was in the basket yesterday.', pastZh: '昨天湯在籃子裡',
    future: 'The soup will be in the basket tomorrow.', futureZh: '明天湯會在籃子裡',
    wh: 'Where is the soup?', whZh: '湯在哪裡？'
  }),
  beBase({
    id: 'be-10', rows: [1110, 1303], image: 1110,
    present: 'The roof is red like the flag.', zh: '屋頂像國旗一樣是紅色的', be: 'is',
    past: 'The roof was red like the flag yesterday.', pastZh: '昨天屋頂像國旗一樣是紅色的',
    future: 'The roof will be red like the flag tomorrow.', futureZh: '明天屋頂會像國旗一樣是紅色的',
    wh: 'What is red like the flag?', whZh: '什麼像國旗一樣是紅色的？'
  }),
  beBase({
    id: 'be-11', rows: [1157, 869], image: 1157,
    present: 'Golden honey is on my sandwich.', zh: '金黃色的蜂蜜在我的三明治上', be: 'is',
    past: 'Golden honey was on my sandwich yesterday.', pastZh: '昨天金黃色的蜂蜜在我的三明治上',
    future: 'Golden honey will be on my sandwich tomorrow.', futureZh: '明天金黃色的蜂蜜會在我的三明治上',
    wh: 'What is on my sandwich?', whZh: '我的三明治上有什麼？'
  }),
  beBase({
    id: 'be-12', rows: [1067, 212], image: 1067,
    present: 'Those sweet drinks are bad for you.', zh: '那些甜飲料對你有害', be: 'are',
    past: 'Those sweet drinks were bad for you yesterday.', pastZh: '昨天那些甜飲料對你有害',
    future: 'Those sweet drinks will be bad for you tomorrow.', futureZh: '明天那些甜飲料會對你有害',
    wh: 'What is bad for you?', whZh: '什麼對你有害？'
  }),
  beBase({
    id: 'be-13', rows: [770, 1110], image: 770,
    present: 'The flag is made of plastic.', zh: '這面國旗是塑膠做的', be: 'is',
    past: 'The flag was made of plastic yesterday.', pastZh: '昨天這面國旗是塑膠做的',
    future: 'The flag will be made of plastic tomorrow.', futureZh: '明天這面國旗會是塑膠做的',
    wh: 'What is made of plastic?', whZh: '什麼是塑膠做的？'
  }),
  beBase({
    id: 'be-14', rows: [636, 209], image: 636,
    present: 'The quantity of students is 29.', zh: '學生的數量是 29', be: 'is',
    past: 'The quantity of students was 29 yesterday.', pastZh: '昨天學生的數量是 29',
    future: 'The quantity of students will be 29 tomorrow.', futureZh: '明天學生的數量會是 29',
    wh: 'What is the quantity of students?', whZh: '學生的數量是多少？'
  }),
  beBase({
    id: 'be-15', rows: [901, 1098], image: 901,
    present: 'My teammates are busy today.', zh: '我的隊友今天很忙', be: 'are',
    past: 'My teammates were busy yesterday.', pastZh: '昨天我的隊友很忙',
    future: 'My teammates will be busy tomorrow.', futureZh: '明天我的隊友會很忙',
    wh: 'Who is busy today?', whZh: '今天誰很忙？'
  }),
  beBase({
    id: 'be-16', rows: [285, 1098], image: 285,
    present: 'My teammates are good at volleyball.', zh: '我的隊友擅長排球', be: 'are',
    past: 'My teammates were good at volleyball yesterday.', pastZh: '昨天我的隊友擅長排球',
    future: 'My teammates will be good at volleyball tomorrow.', futureZh: '明天我的隊友會擅長排球',
    wh: 'What sport are my teammates good at?', whZh: '我的隊友擅長什麼運動？'
  }),
  beBase({
    id: 'be-17', rows: [596, 215], image: 596,
    present: 'A bird is stuck in the tree.', zh: '一隻鳥被困在樹上', be: 'is',
    past: 'A bird was stuck in the tree yesterday.', pastZh: '昨天一隻鳥被困在樹上',
    future: 'A bird will be stuck in the tree tomorrow.', futureZh: '明天一隻鳥會被困在樹上',
    wh: 'Where is the bird?', whZh: '鳥在哪裡？'
  }),
  beBase({
    id: 'be-18', rows: [661, 751], image: 661,
    present: 'The trainer is near the lighthouse.', zh: '教練在燈塔附近', be: 'is',
    past: 'The trainer was near the lighthouse yesterday.', pastZh: '昨天教練在燈塔附近',
    future: 'The trainer will be near the lighthouse tomorrow.', futureZh: '明天教練會在燈塔附近',
    wh: 'Where is the trainer?', whZh: '教練在哪裡？'
  }),
  beBase({
    id: 'be-19', rows: [765, 751], image: 765,
    present: 'The HSR is near the lighthouse.', zh: '高鐵在燈塔附近', be: 'is',
    past: 'The HSR was near the lighthouse yesterday.', pastZh: '昨天高鐵在燈塔附近',
    future: 'The HSR will be near the lighthouse tomorrow.', futureZh: '明天高鐵會在燈塔附近',
    wh: 'Where is the HSR?', whZh: '高鐵在哪裡？'
  }),
  beBase({
    id: 'be-20', rows: [869, 1180], image: 869,
    present: 'My plate is full of tomatoes.', zh: '我的盤子裝滿了番茄', be: 'is',
    past: 'My plate was full of tomatoes yesterday.', pastZh: '昨天我的盤子裝滿了番茄',
    future: 'My plate will be full of tomatoes tomorrow.', futureZh: '明天我的盤子會裝滿番茄',
    wh: 'What is on my plate?', whZh: '我的盤子上有什麼？'
  }),
  beBase({
    id: 'be-21', rows: [990, 235], image: 990,
    present: 'The tomato is a healthy fruit.', zh: '番茄是一種健康的水果', be: 'is',
    past: 'The tomato was a healthy fruit yesterday.', pastZh: '昨天番茄是一種健康的水果',
    future: 'The tomato will be a healthy fruit tomorrow.', futureZh: '明天番茄會是一種健康的水果',
    wh: 'What is a healthy fruit?', whZh: '什麼是一種健康的水果？'
  }),
  beBase({
    id: 'be-22', rows: [251, 396], image: 251,
    present: 'The king is in this story.', zh: '國王在這個故事裡', be: 'is',
    past: 'The king was in this story yesterday.', pastZh: '昨天國王在這個故事裡',
    future: 'The king will be in this story tomorrow.', futureZh: '明天國王會在這個故事裡',
    wh: 'Who is in this story?', whZh: '誰在這個故事裡？'
  }),
  beBase({
    id: 'be-23', rows: [252, 256], image: 252,
    present: 'The cat is in my photo.', zh: '貓在我的照片裡', be: 'is',
    past: 'The cat was in my photo yesterday.', pastZh: '昨天貓在我的照片裡',
    future: 'The cat will be in my photo tomorrow.', futureZh: '明天貓會在我的照片裡',
    wh: 'Who is in my photo?', whZh: '誰在我的照片裡？'
  }),
  beBase({
    id: 'be-24', rows: [279, 596], image: 279,
    present: 'The snow is white on the tree.', zh: '樹上的雪是白色的', be: 'is',
    past: 'The snow was white on the tree yesterday.', pastZh: '昨天樹上的雪是白色的',
    future: 'The snow will be white on the tree tomorrow.', futureZh: '明天樹上的雪會是白色的',
    wh: 'What is white on the tree?', whZh: '樹上什麼是白色的？'
  }),
  beBase({
    id: 'be-25', rows: [1184, 233], image: 1184,
    present: 'The basket is on the chair.', zh: '籃子在椅子上', be: 'is',
    past: 'The basket was on the chair yesterday.', pastZh: '昨天籃子在椅子上',
    future: 'The basket will be on the chair tomorrow.', futureZh: '明天籃子會在椅子上',
    wh: 'Where is the basket?', whZh: '籃子在哪裡？'
  })
];

export const DO_BASES = [
  doBase({
    id: 'do-01', rows: [877, 751], image: 877,
    present: 'A camel carries water at night.', subj: 'A camel', vbase: 'carry', v3: 'carries', rest: 'water at night', aux: 'does',
    zh: '一隻駱駝在晚上運水', negativeZh: '一隻駱駝不在晚上運水', be: 'is', ving: 'carrying',
    continuous: 'A camel is carrying water at night.', continuousZh: '一隻駱駝正在晚上運水',
    future: 'A camel will carry water tomorrow.', futureZh: '明天一隻駱駝會運水',
    wh: 'What does the camel carry?', whZh: '駱駝運什麼？'
  }),
  doBase({
    id: 'do-02', rows: [885, 971], image: 885,
    present: 'The shy sheep looks at the flowers.', subj: 'The shy sheep', vbase: 'look', v3: 'looks', rest: 'at the flowers', aux: 'does',
    zh: '害羞的羊看著花', negativeZh: '害羞的羊不看花', be: 'is', ving: 'looking',
    continuous: 'The shy sheep is looking at the flowers.', continuousZh: '害羞的羊正在看花',
    future: 'The shy sheep will look at the flowers tomorrow.', futureZh: '明天害羞的羊會看花',
    wh: 'What does the sheep look at?', whZh: '羊在看什麼？'
  }),
  doBase({
    id: 'do-03', rows: [950, 893], image: 950,
    present: 'The dogs pull the sled near the girl.', subj: 'The dogs', vbase: 'pull', v3: 'pull', rest: 'the sled near the girl', aux: 'do',
    zh: '狗在女孩旁邊拉雪橇', negativeZh: '狗不在女孩旁邊拉雪橇', be: 'are', ving: 'pulling',
    continuous: 'The dogs are pulling the sled near the girl.', continuousZh: '狗正在女孩旁邊拉雪橇',
    future: 'The dogs will pull the sled tomorrow.', futureZh: '明天狗會拉雪橇',
    wh: 'What do the dogs pull?', whZh: '狗拉什麼？'
  }),
  doBase({
    id: 'do-04', rows: [974, 1113], image: 974,
    present: 'Computers help us write to friends.', subj: 'Computers', vbase: 'help', v3: 'help', rest: 'us write to friends', aux: 'do',
    zh: '電腦幫我們寫信給朋友', negativeZh: '電腦不幫我們寫信給朋友', be: 'are', ving: 'helping',
    continuous: 'Computers are helping us write to friends.', continuousZh: '電腦正在幫我們寫信給朋友',
    future: 'Computers will help us write to friends tomorrow.', futureZh: '明天電腦會幫我們寫信給朋友',
    wh: 'What do computers help us do?', whZh: '電腦幫我們做什麼？'
  }),
  doBase({
    id: 'do-05', rows: [987, 255], image: 987,
    present: 'I spell the word with one pencil.', subj: 'I', vbase: 'spell', v3: 'spell', rest: 'the word with one pencil', aux: 'do',
    zh: '我用一支鉛筆拼出這個單字', negativeZh: '我不用一支鉛筆拼出這個單字', be: 'am', ving: 'spelling',
    continuous: 'I am spelling the word with one pencil.', continuousZh: '我正在用一支鉛筆拼出這個單字',
    future: 'I will spell the word with one pencil tomorrow.', futureZh: '明天我會用一支鉛筆拼出這個單字',
    wh: 'How do I spell the word?', whZh: '我怎麼拼這個單字？'
  }),
  doBase({
    id: 'do-06', rows: [1022, 1161], image: 1022,
    present: 'The writer cooks cabbage and carrots.', subj: 'The writer', vbase: 'cook', v3: 'cooks', rest: 'cabbage and carrots', aux: 'does',
    zh: '作家煮高麗菜和胡蘿蔔', negativeZh: '作家不煮高麗菜和胡蘿蔔', be: 'is', ving: 'cooking',
    continuous: 'The writer is cooking cabbage and carrots.', continuousZh: '作家正在煮高麗菜和胡蘿蔔',
    future: 'The writer will cook cabbage and carrots tomorrow.', futureZh: '明天作家會煮高麗菜和胡蘿蔔',
    wh: 'What does the writer cook?', whZh: '作家煮什麼？'
  }),
  doBase({
    id: 'do-07', rows: [1046, 1247], image: 1046,
    present: 'I check the schedule for the tape.', subj: 'I', vbase: 'check', v3: 'check', rest: 'the schedule for the tape', aux: 'do',
    zh: '我查看錄音帶的行程表', negativeZh: '我不查看錄音帶的行程表', be: 'am', ving: 'checking',
    continuous: 'I am checking the schedule for the tape.', continuousZh: '我正在查看錄音帶的行程表',
    future: 'I will check the schedule for the tape tomorrow.', futureZh: '明天我會查看錄音帶的行程表',
    wh: 'What do I check?', whZh: '我查看什麼？'
  }),
  doBase({
    id: 'do-08', rows: [1138, 1144], image: 1138,
    present: 'I go to the doctor for medicine.', subj: 'I', vbase: 'go', v3: 'go', rest: 'to the doctor for medicine', aux: 'do',
    zh: '我去看醫生拿藥', negativeZh: '我不去看醫生拿藥', be: 'am', ving: 'going',
    continuous: 'I am going to the doctor for medicine.', continuousZh: '我正在去看醫生拿藥',
    future: 'I will go to the doctor for medicine tomorrow.', futureZh: '明天我會去看醫生拿藥',
    wh: 'Why do I go to the doctor?', whZh: '我為什麼去看醫生？'
  }),
  doBase({
    id: 'do-09', rows: [1150, 215], image: 1150,
    present: 'We feed birds in the tree.', subj: 'We', vbase: 'feed', v3: 'feed', rest: 'birds in the tree', aux: 'do',
    zh: '我們在樹上餵鳥', negativeZh: '我們不在樹上餵鳥', be: 'are', ving: 'feeding',
    continuous: 'We are feeding birds in the tree.', continuousZh: '我們正在樹上餵鳥',
    future: 'We will feed birds in the tree tomorrow.', futureZh: '明天我們會在樹上餵鳥',
    wh: 'What do we feed?', whZh: '我們餵什麼？'
  }),
  doBase({
    id: 'do-10', rows: [1153, 1144], image: 1153,
    present: 'This remedy helps me at the clinic.', subj: 'This remedy', vbase: 'help', v3: 'helps', rest: 'me at the clinic', aux: 'does',
    zh: '這個藥物在診所幫助我', negativeZh: '這個藥物在診所不幫助我', be: 'is', ving: 'helping',
    continuous: 'This remedy is helping me at the clinic.', continuousZh: '這個藥物正在診所幫助我',
    future: 'This remedy will help me at the clinic tomorrow.', futureZh: '明天這個藥物會在診所幫助我',
    wh: 'Where does this remedy help me?', whZh: '這個藥物在哪裡幫助我？'
  }),
  doBase({
    id: 'do-11', rows: [1161, 1182], image: 1161,
    present: 'We cook cabbage in the soup.', subj: 'We', vbase: 'cook', v3: 'cook', rest: 'cabbage in the soup', aux: 'do',
    zh: '我們在湯裡煮高麗菜', negativeZh: '我們不在湯裡煮高麗菜', be: 'are', ving: 'cooking',
    continuous: 'We are cooking cabbage in the soup.', continuousZh: '我們正在湯裡煮高麗菜',
    future: 'We will cook cabbage in the soup tomorrow.', futureZh: '明天我們會在湯裡煮高麗菜',
    wh: 'What do we cook in the soup?', whZh: '我們在湯裡煮什麼？'
  }),
  doBase({
    id: 'do-12', rows: [256, 1129], image: 1129,
    present: 'We smile and put away the book.', subj: 'We', vbase: 'smile', v3: 'smile', rest: 'and put away the book', aux: 'do',
    zh: '我們微笑並把書收好', negativeZh: '我們不微笑也不把書收好', be: 'are', ving: 'smiling',
    continuous: 'We are smiling and putting away the book.', continuousZh: '我們正在微笑並把書收好',
    future: 'We will smile and put away the book tomorrow.', futureZh: '明天我們會微笑並把書收好',
    wh: 'What do we put away?', whZh: '我們把什麼收好？'
  }),
  doBase({
    id: 'do-13', rows: [1232, 1244], image: 1244,
    present: 'We build a routine to break a habit.', subj: 'We', vbase: 'build', v3: 'build', rest: 'a routine to break a habit', aux: 'do',
    zh: '我們建立例行公事來改掉一個習慣', negativeZh: '我們不建立例行公事來改掉一個習慣', be: 'are', ving: 'building',
    continuous: 'We are building a routine to break a habit.', continuousZh: '我們正在建立例行公事來改掉一個習慣',
    future: 'We will build a routine to break a habit tomorrow.', futureZh: '明天我們會建立例行公事來改掉一個習慣',
    wh: 'Why do we build a routine?', whZh: '我們為什麼建立例行公事？'
  }),
  doBase({
    id: 'do-14', rows: [1303, 1129], image: 1303,
    present: 'I put my book on the iron roof.', subj: 'I', vbase: 'put', v3: 'put', rest: 'my book on the iron roof', aux: 'do',
    zh: '我把書放在鐵製屋頂上', negativeZh: '我不把書放在鐵製屋頂上', be: 'am', ving: 'putting',
    continuous: 'I am putting my book on the iron roof.', continuousZh: '我正在把書放在鐵製屋頂上',
    future: 'I will put my book on the iron roof tomorrow.', futureZh: '明天我會把書放在鐵製屋頂上',
    wh: 'Where do I put my book?', whZh: '我把書放在哪裡？'
  }),
  doBase({
    id: 'do-15', rows: [710, 233], image: 710,
    present: 'I put my bag on the bus.', subj: 'I', vbase: 'put', v3: 'put', rest: 'my bag on the bus', aux: 'do',
    zh: '我把包包放在公車上', negativeZh: '我不把包包放在公車上', be: 'am', ving: 'putting',
    continuous: 'I am putting my bag on the bus.', continuousZh: '我正在把包包放在公車上',
    future: 'I will put my bag on the bus tomorrow.', futureZh: '明天我會把包包放在公車上',
    wh: 'Where do I put my bag?', whZh: '我把包包放在哪裡？'
  }),
  doBase({
    id: 'do-16', rows: [684, 645], image: 684,
    present: 'Our adventure starts at the new landmark.', subj: 'Our adventure', vbase: 'start', v3: 'starts', rest: 'at the new landmark', aux: 'does',
    zh: '我們的冒險從新的地標開始', negativeZh: '我們的冒險不從新的地標開始', be: 'is', ving: 'starting',
    continuous: 'Our adventure is starting at the new landmark.', continuousZh: '我們的冒險正在新的地標開始',
    future: 'Our adventure will start at the new landmark tomorrow.', futureZh: '明天我們的冒險會從新的地標開始',
    wh: 'Where does our adventure start?', whZh: '我們的冒險從哪裡開始？'
  }),
  doBase({
    id: 'do-17', rows: [948, 680], image: 948,
    present: 'We follow the GPS direction to the prize.', subj: 'We', vbase: 'follow', v3: 'follow', rest: 'the GPS direction to the prize', aux: 'do',
    zh: '我們跟著 GPS 方向走向獎品', negativeZh: '我們不跟著 GPS 方向走向獎品', be: 'are', ving: 'following',
    continuous: 'We are following the GPS direction to the prize.', continuousZh: '我們正在跟著 GPS 方向走向獎品',
    future: 'We will follow the GPS direction to the prize tomorrow.', futureZh: '明天我們會跟著 GPS 方向走向獎品',
    wh: 'What do we follow?', whZh: '我們跟著什麼？'
  }),
  doBase({
    id: 'do-18', rows: [279, 215], image: 215,
    present: 'Birds sleep in the snow.', subj: 'Birds', vbase: 'sleep', v3: 'sleep', rest: 'in the snow', aux: 'do',
    zh: '鳥在雪地裡睡覺', negativeZh: '鳥不在雪地裡睡覺', be: 'are', ving: 'sleeping',
    continuous: 'Birds are sleeping in the snow.', continuousZh: '鳥正在雪地裡睡覺',
    future: 'Birds will sleep in the snow tomorrow.', futureZh: '明天鳥會在雪地裡睡覺',
    wh: 'Where do birds sleep?', whZh: '鳥在哪裡睡覺？'
  }),
  doBase({
    id: 'do-19', rows: [271, 260], image: 271,
    present: 'My dad reads many books.', subj: 'My dad', vbase: 'read', v3: 'reads', rest: 'many books', aux: 'does',
    zh: '我爸爸讀很多書', negativeZh: '我爸爸不讀很多書', be: 'is', ving: 'reading',
    continuous: 'My dad is reading many books.', continuousZh: '我爸爸正在讀很多書',
    future: 'My dad will read many books tomorrow.', futureZh: '明天我爸爸會讀很多書',
    wh: 'What does my dad read?', whZh: '我爸爸讀什麼？'
  }),
  doBase({
    id: 'do-20', rows: [271, 208], image: 208,
    present: 'My dad waves at the gate.', subj: 'My dad', vbase: 'wave', v3: 'waves', rest: 'at the gate', aux: 'does',
    zh: '我爸爸在門口揮手', negativeZh: '我爸爸不在門口揮手', be: 'is', ving: 'waving',
    continuous: 'My dad is waving at the gate.', continuousZh: '我爸爸正在門口揮手',
    future: 'My dad will wave at the gate tomorrow.', futureZh: '明天我爸爸會在門口揮手',
    wh: 'Who waves at the gate?', whZh: '誰在門口揮手？'
  }),
  doBase({
    id: 'do-21', rows: [208, 256], image: 256,
    present: 'We wave in the photo.', subj: 'We', vbase: 'wave', v3: 'wave', rest: 'in the photo', aux: 'do',
    zh: '我們在照片裡揮手', negativeZh: '我們不在照片裡揮手', be: 'are', ving: 'waving',
    continuous: 'We are waving in the photo.', continuousZh: '我們正在照片裡揮手',
    future: 'We will wave in the photo tomorrow.', futureZh: '明天我們會在照片裡揮手',
    wh: 'What do we do in the photo?', whZh: '我們在照片裡做什麼？'
  }),
  doBase({
    id: 'do-22', rows: [232, 775], image: 232,
    present: 'The cat runs through the open door.', subj: 'The cat', vbase: 'run', v3: 'runs', rest: 'through the open door', aux: 'does',
    zh: '貓跑過開著的門', negativeZh: '貓不跑過開著的門', be: 'is', ving: 'running',
    continuous: 'The cat is running through the open door.', continuousZh: '貓正在跑過開著的門',
    future: 'The cat will run through the open door tomorrow.', futureZh: '明天貓會跑過開著的門',
    wh: 'Where does the cat run?', whZh: '貓跑到哪裡？'
  }),
  doBase({
    id: 'do-23', rows: [233, 1129], image: 233,
    present: 'I put my book on the chair.', subj: 'I', vbase: 'put', v3: 'put', rest: 'my book on the chair', aux: 'do',
    zh: '我把書放在椅子上', negativeZh: '我不把書放在椅子上', be: 'am', ving: 'putting',
    continuous: 'I am putting my book on the chair.', continuousZh: '我正在把書放在椅子上',
    future: 'I will put my book on the chair tomorrow.', futureZh: '明天我會把書放在椅子上',
    wh: 'Where is my book?', whZh: '我的書在哪裡？'
  }),
  doBase({
    id: 'do-24', rows: [224, 231], image: 224,
    present: 'I eat rice and a plum.', subj: 'I', vbase: 'eat', v3: 'eat', rest: 'rice and a plum', aux: 'do',
    zh: '我吃米飯和一個李子', negativeZh: '我不吃米飯和一個李子', be: 'am', ving: 'eating',
    continuous: 'I am eating rice and a plum.', continuousZh: '我正在吃米飯和一個李子',
    future: 'I will eat rice and a plum tomorrow.', futureZh: '明天我會吃米飯和一個李子',
    wh: 'What do I eat?', whZh: '我吃什麼？'
  }),
  doBase({
    id: 'do-25', rows: [246, 225], image: 246,
    present: 'I drink water in the bright sun.', subj: 'I', vbase: 'drink', v3: 'drink', rest: 'water in the bright sun', aux: 'do',
    zh: '我在明亮的陽光下喝水', negativeZh: '我不在明亮的陽光下喝水', be: 'am', ving: 'drinking',
    continuous: 'I am drinking water in the bright sun.', continuousZh: '我正在明亮的陽光下喝水',
    future: 'I will drink water in the bright sun tomorrow.', futureZh: '明天我會在明亮的陽光下喝水',
    wh: 'What do I drink in the sun?', whZh: '我在陽光下喝什麼？'
  })
];
