// Each item has stable local ID, source key, prompt, best answer, alternatives and feedback.
// Imported lessons are validated on every read, then escaped before rendering as text.
const caa = 'https://www.caa.gov.tw/Article.aspx?a=';
const copter = 'https://ardupilot.org/copter/docs/';
const sources = {
  cn: ['CCAR-92 原文', 'https://xxgk.mot.gov.cn/2020/jigou/fgs/202401/t20240103_3980642.html'],
  cnRules: ['中國民航局｜飛行管理暫行條例', 'https://www.caac.gov.cn/XXGK/XXGK/FLFG/202401/t20240115_222642.html'],
  area: ['臺灣民航局｜活動區域', caa + '2429&lang=1'],
  conduct: ['臺灣民航局｜操作規範', caa + '2430&lang=1'],
  license: ['臺灣民航局｜註冊與操作證', caa + '2425&lang=1'],
  coordination: ['臺灣民航局｜災害應變與調度', caa + '2432&lang=1'],
  process: ['臺灣民航局｜緊急事件登載', caa + '3006&lang=1'],
  portal: ['臺灣遙控無人機管理資訊系統', 'https://drone.caa.gov.tw/'],
  stabilize: ['ArduPilot｜自穩', copter + 'stabilize-mode.html'],
  acro: ['ArduPilot｜角速度控制', copter + 'acro-mode.html'],
  altitude: ['ArduPilot｜定高', copter + 'altholdmode.html'],
  loiter: ['ArduPilot｜定點', copter + 'loiter-mode.html'],
  rtl: ['ArduPilot｜返航', copter + 'rtl-mode.html'],
  hover: ['ArduPilot｜懸停推力', copter + 'ac_throttlemid.html'],
  notch: ['ArduPilot｜動態陷波', copter + 'common-throttle-based-notch.html'],
  vibration: ['ArduPilot｜震動量測', copter + 'common-measuring-vibration.html']
};

const units = [
  {
    id: 'fpv', code: 'FPV', title: '飛行手感與模式', topic: '回桿後，飛機會怎麼動？',
    notes: [
      ['看懂控制軸', '橫滾讓左右機臂一高一低，俯仰讓機頭抬起或壓低，偏航則改變機頭方向。第一人稱畫面容易讓人忽略相機本身的仰角。'],
      ['分清角度與角速度', '以 ArduCopter 為例，自穩模式的橫滾桿控制傾角。關閉回平輔助的 Acro 則控制旋轉速率。鬆桿後，後者仍可能維持傾斜。'],
      ['高度與位置分開看', '定高模式由飛控調整升力，風仍會讓機體水平移動。定點模式還需要可靠的位置估計。模擬器的輔助操控與不同實機的設定會有差異。']
    ],
    items: [
      ['roll','stabilize','機頭朝前，右側機臂下降、左側機臂升起。這是哪一軸的動作？','橫滾 Roll','俯仰 Pitch','偏航 Yaw','橫滾繞機體前後軸旋轉。先盯住地平線，就能看出左右傾角。'],
      ['yaw','stabilize','懸停時要讓機頭改朝另一棟樓，主要使用哪個控制？','偏航','升降','俯仰','偏航改變航向。它和側移不同，轉頭後仍要另外確認機體是否漂移。'],
      ['rate','acro','在未開啟回平輔助的 ArduCopter Acro 模式，傾斜後把橫滾桿回中會怎樣？','停止要求繼續旋轉，機體仍可能傾斜','自動回到水平並定點','飛控會把機頭轉回起飛方向','角速度回到零時，傾角未必是零。使用回平輔助時，行為可能不同。'],
      ['wind','stabilize','ArduCopter 自穩模式回平後，側風仍把飛機往右推。原因可能是什麼？','回平只控制姿態，沒有鎖定水平位置','偏航桿回中會自動右移','自穩模式正在執行固定返航程序','機身保持水平不代表地速為零。先分辨目前模式有沒有位置控制。'],
      ['alt','altitude','在 AltHold 模式穩定飛行時，油門桿在中位死區通常代表什麼？','要求維持高度','設定每顆馬達輸出固定為一半','要求飛回原本的水平位置','定高時飛控會依高度與升降速度調整推力，油門桿中位不等於固定馬達輸出。'],
      ['expo','acro','ArduCopter Acro 的搖桿曲線由線性改為適量正 Expo，最明顯的影響在哪裡？','中心附近小幅推桿的角速度指令變細緻','定點精度自動提高','滿桿後保證飛行速度減半','適量正 Expo 讓中心附近的角速度反應較柔和，滿桿角速度仍由速率設定限制。'],
      ['position','loiter','自穩回平正常，但切換定點前已出現位置估計異常。該如何判讀？','姿態穩定仍不足以證明能定點','只要看得到畫面就能鎖位','增加相機視角即可重新定位','定點需要可信的水平位置與速度資訊。先處理定位異常，不能靠自穩表現推論定點能力。'],
      ['axis','acro','以機體座標操控穿越機，飛機已明顯側傾，此時偏航會繞哪一條軸？','隨機身傾斜的上下軸','永遠垂直於地面的軸','穿過左右兩側機臂的軸','機體座標會隨姿態轉動，因此大角度傾斜時，偏航在畫面上的效果也會改變。']
    ]
  },
  {
    id: 'caac', code: 'CAAC', title: '中國大陸民航規則', topic: '從任務風險判斷飛行條件',
    notes: [
      ['辨認運行類別', 'CCAR-92 以場景與風險區分開放類、特定類及審定類。機體大小和運行風險是不同概念，不能只憑槳徑判定適用條件。'],
      ['準備任務', '以符合第 92.623 條適用條件的任務為例，飛行前要確認天氣、場地、電量及鏈路，並向團隊交代備降地點、各自職責和異常處置。'],
      ['掌握目視與避讓', '需依視距內程序飛行時，操控員或觀測員要直接目視航空器。使用自動航線仍需留意人群、有人機及臨時空域限制。']
    ],
    items: [
      ['class','cn','依 CCAR-92 第 92.7 條，區分開放類、特定類、審定類的核心是什麼？','運行場景及安全風險','遙控器的通道數','相機能否輸出高畫質影像','同一機型用於不同場景，涉及的風險和管理條件也可能不同。'],
      ['special','cn','任務評估結果屬於「特定類」，除一般運行要求外，還應做什麼？','事先制定相應的風險緩解措施','飛完再補寫所有防護措施','只要機身標示型號即可','依第 92.7 條，特定類要求事前規劃如何降低該場景的風險。'],
      ['prep','cn','依第 92.623 條準備小型民用無人機的巡查飛行，發現鏈路間歇中斷，何者恰當？','暫緩起飛，查明並確認鏈路符合任務要求','先離地，讓自動航線代替檢查','只要有電池備品就可起飛','飛行前要檢查組件、電池及通信鏈路。預先存入航線無法取代通信檢查。'],
      ['brief','cn','小型民用無人機任務簡報只談拍攝角度，還缺哪一項重要內容？','緊急備降地點、分工及處置預案','影片片頭字型','社群發布時段','第 92.623 條要求團隊理解任務條件與風險，並事先規劃緊急處置。'],
      ['notice','cn','原先可飛的區域出現臨時限制通告，依第 92.625 條應如何處理？','確認限制範圍，未獲所需特別批准不得進入','只要沿用原航線就不受影響','改用手動模式即可進入','臨時限制會改變原有飛行條件。獲准進入後也須遵循空中交通管制指令。'],
      ['vlos','cn','依第 92.631 條執行視距內程序，操控員戴 FPV 眼鏡，團隊如何滿足直接目視這一項要求？','由觀測員直接目視機體，持續觀察','觀測員同步觀看同一個圖傳畫面','只看地圖上的飛機符號','視距內程序要求操控員或觀測員直接目視機體。僅有機載影像不足以滿足這個條件，其他適用要求仍需遵守。'],
      ['priority','cn','執行民用無人機航拍時發現有人駕駛航空器接近，依第 92.629 條應如何處理？','主動避讓，維持安全間隔','優先完成預設航點','以先到先飛決定優先權','飛行計畫不能取代避讓義務。民用無人機應避讓有人駕駛航空器。'],
      ['override','cn','依第 92.633 條，在超視距運行中開啟自動模式，操控員需要保有什麼能力？','隨時介入並接管控制','只在起點和終點才可控制','只能要求電腦自行修正任務','自動模式並未解除接管責任。當不能依計畫繼續或已危及他人時，應立即停止飛行活動。']
    ]
  },
  {
    id: 'caa', code: 'CAA', title: '臺灣空域與操作', topic: '為同一地點重新查核飛行條件',
    notes: [
      ['飛行前先查公告', '同一處河堤可能受到機場周邊、地方政府或臨時公告限制。確認今天的時間、位置、高度與活動內容，並查核所需許可。'],
      ['分開檢查人、機與活動', '操作人資格、航空器註冊和活動許可是三件事。取得其中一項，不代表其他要求也已符合。'],
      ['辨認一般操作限制', '以下情境依臺灣一般民用操作、未獲排除限制的情況出題。四百呎是相對當地地面或水面的高度上限，所在地的限制可能更嚴格。']
    ],
    items: [
      ['map','area','昨天在同一片河堤拍攝過，今天換時段飛行前先做什麼？','再查活動區域、時間限制及最新公告','沿用昨天的地圖截圖即可','只確認遙控器可以開機','地方政府可公告活動區域及時間。應核對最新公告及所需許可。'],
      ['height','conduct','一般民用操作下，四百呎高度限制是從哪裡量起？','飛機當下所在位置的地面或水面','起飛點的海拔零點','飛行員手持遙控器的高度','飛越下坡或河谷時，飛機即使維持相同海拔，離地高度仍可能增加。另需考慮當地更嚴的限制。'],
      ['fpveye','conduct','在臺灣一般目視操作下，飛機已飛到肉眼看不到的位置，但圖傳仍清楚，如何判斷？','圖傳不能用來延伸一般目視作業距離','只要畫面沒有延遲就符合目視要求','將畫面放大就可替代目視','操作人須留意機體與周遭狀況。一般目視操作不能單靠 FPV 畫面延伸飛航距離。'],
      ['overcrowd','conduct','活動現場突然聚集人群，原航線將飛越人群上方，應如何處置？','避開人群，無法維持安全就中止','提高相機角度後照飛','只要不拍到臉就可通過','一般操作禁止在人群聚集或室外集會遊行上空活動。影像是否可識別人臉不影響這項限制。'],
      ['two','conduct','一位操作人想同時控制兩架正在飛行的無人機，一架已開啟自動航線。一般規則如何判斷？','一般操作不允許一人同時控制兩架','自動航線永遠不受限制','只要兩架使用不同頻道就可以','執行自動航線仍有監看與避碰責任。未經適用的限制排除，不可同時控制兩架以上。'],
      ['license','license','自然人所有、最大起飛重量未滿 250 公克的飛機，獲免註冊後還須查什麼？','所在地的空域及操作限制','只要確認有辦理網路會員','任何地點都不必再查','註冊義務和活動規範分開判定。其他所有人類別另有要求。'],
      ['permit','area','手上已有操作證，前方位於航空站周圍公告禁止飛行的範圍。能否只憑操作證進入？','不能，仍須依法確認活動資格及許可','可以，操作證已經涵蓋所有空域','可進入，但只能錄影不能拍照','證照證明人員資格，無法取代特定區域的飛航限制及申請程序。'],
      ['sunset','conduct','一般戶外飛行遇到日落，拍攝還剩一段，原計畫沒有夜間許可。該怎麼安排？','預留返航時間，在日落前結束','只要開燈就能繼續拍攝','日落後改用定點模式即可','臺灣一般操作限制涵蓋日落至日出前。燈光與飛行模式都不能取代適用的核准程序。']
    ]
  },
  {
    id: 'rescue', code: 'SAR', title: '救災協作與判讀', topic: '從現場指揮到飛行紀錄',
    notes: [
      ['先協調空域', '以下以臺灣民用支援團隊為例。災害應變警戒區或指定區內，依災害應變中心指揮官調度。分清誰能批准任務、誰負責觀察及誰負責回報。'],
      ['給救援航空器留出空間', '發現救援直升機接近時，優先避讓並按預案回報。不要為了拍攝而追蹤或靠近救援機。'],
      ['分開看設定與實測', '以 ArduCopter 為例，設定檔記錄飛控要怎麼做，飛行日誌才記錄飛行當下的反應。檢查返航點、動力餘裕與感測器資料，再決定是否適合後續任務。']
    ],
    items: [
      ['command','coordination','臺灣災害應變期間，民用支援隊抵達政府劃定的警戒區，誰負責統一調度？','各級政府災害應變中心指揮官','最先抵達的空拍隊','持有最高階相機的飛手','警戒區或指定區內有多種救援資源共同運作。應先納入現場指揮調度，確認相關程序。'],
      ['handoff','process','民用支援隊經災害應變中心協調，依民航局緊急事件流程執行任務，飛航前後應做什麼？','依規定登載飛航資訊並辦理報到、報離','只要拍照存證即可','離場後只向群組傳一張地圖','依民航局說明，可透過遙控無人機管理資訊系統的緊急事件活動功能登載。仍應配合指揮調度。'],
      ['helicopter','conduct','支援空拍期間，觀察員通報有救援直升機接近，優先處理什麼？','依現場預案避讓並回報，必要時中止','飛近直升機確認機號','維持原航線直到拍完','預防與其他航空器接近或碰撞是持續責任。避讓時仍要顧及地面人員與障礙物。'],
      ['noassignment','coordination','警戒區外的民用飛手看到網路尋人訊息，想飛入應變警戒區協助。應先做什麼？','聯絡應變指揮體系，確認派遣及適用程序','依貼文座標立即起飛','只向社群直播即可進入','網路求助無法代替正式協調。自行飛入可能影響空中救援與其他機組。'],
      ['home','rtl','在新地點執行河岸巡查，ArduCopter 顯示定位不可靠。對返航功能的哪個判斷較恰當？','先確認位置估計、返航點與沿途淨空','設定固定返航高度就一定能避開障礙','返航點永遠跟著遙控器移動','RTL 依賴可靠定位與正確的返航點。路線上的地形及障礙物仍需規劃。'],
      ['clip','vibration','救災演練結束後看到 VIBE 的 Clip 計數在平穩飛行期間持續累加。這表示什麼？','加速度計反覆超出量程，需要檢查震動','相機快門拍攝張數增加','代表飛控成功偵測更多衛星','Clip 是感測器達到量程上限的次數。持續累加可能影響位置及高度估計，應先排查震動來源。'],
      ['weight','hover','救災用六軸機的文件把重量從 4.5 改正為 6.2 公斤，實機沒有改裝。如何確認懸停推力？','核對實機穩定懸停的學習結果與日誌','照文件重量增加的百分比直接放大推力','所有六軸機一律設為同一數值','更正文件不會改變機體。可檢查穩定懸停時的 CTUN.ThO 等資料，不可只憑重量推斷。'],
      ['notch','notch','同樣規格的兩架救援機，能只憑槳尺寸決定相同的油門追蹤陷波頻率嗎？','應先識別各機懸停時的馬達噪音頻率','可以，一律採用固定的 70 Hz','可以，將相機幀率當作基頻','陷波要針對實際噪音與參考推力設定。用頻譜確認馬達特徵，再檢查濾波成效。']
    ]
  }
];

const builtIn = units.flatMap(unit => unit.items.map(([id, source, prompt, answer, b, c, why]) =>
  ({ id, unit, source, prompt, options: [answer,b,c], why })));
const heading = { mixed: '綜合測驗', retry: '錯題回練', local:'自訂題庫' };
for (const unit of units) heading[unit.id] = unit.title;

const maxQuestions = 40;
const fileLimit = 128 * 1024;
const sampleBank = {
  title: '目視飛行小組練習',
  questions: [{
    question: '機頭保持朝前，左右機臂一高一低，這是哪一軸的轉動？',
    choices: ['偏航', '橫滾', '俯仰'],
    answer: 2,
    explanation: '橫滾是繞機體前後軸旋轉。'
  }, {
    question: '要在懸停時改變機頭方向，主要使用哪一軸？',
    choices: ['偏航', '橫滾', '俯仰'],
    answer: 1,
    explanation: '偏航改變機頭方向。'
  }]
};
function validateBank(input) {
  const field = (value,max,name) => {
    if (typeof value !== 'string' || !value.trim() || value.length > max ||
        /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)) {
      throw new Error(`${name}須為 1 至 ${max} 字的單行文字。`);
    }
    return value.trim();
  };
  const title = field(input?.title,36,'題庫名稱');
  if (!Array.isArray(input.questions) || !input.questions.length || input.questions.length > maxQuestions)
    throw new Error(`每份題庫需有 1 至 ${maxQuestions} 題。`);
  const seen = new Set();
  return {title,questions:input.questions.map((row,i) => {
    const prefix = `第 ${i+1} 題`;
    const question = field(row?.question,180,prefix+'的題目');
    if (seen.has(question)) throw new Error(`${prefix}與前面的題目重複。`);
    seen.add(question);
    if (!Array.isArray(row.choices) || row.choices.length !== 3)
      throw new Error(`${prefix}需要三個選項。`);
    const choices = row.choices.map(s => field(s,100,prefix+'的選項'));
    if (new Set(choices).size !== 3) throw new Error(`${prefix}的選項不可重複。`);
    if (![1,2,3].includes(row.answer)) throw new Error(`${prefix}的 answer 請填 1、2 或 3。`);
    const explanation = field(row.explanation,360,prefix+'的解析');
    return {question, choices, answer:row.answer, explanation};
  })};
}
function plain(s) {
  return s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('"','&quot;').replaceAll("'",'&#39;');
}
function localItems(bank) {
  const unit = {id:'local', code:'自訂', title:plain(bank.title)};
  return bank.questions.map((row,i) => {
    const options = row.choices.map(plain);
    const [correct] = options.splice(row.answer - 1, 1);
    return {id:'local-'+i, unit, source:'local', prompt:plain(row.question),
      options:[correct,...options], why:plain(row.explanation)};
  });
}

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i+1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function citation(id) {
  if (id === 'local') return '<small>本機匯入的題目與解析，請與出題者確認內容。</small>';
  const [name,url] = sources[id];
  return `<a href="${url}" target="_blank" rel="noopener noreferrer">${name} ↗</a>`;
}
function button(action, label, primary = false) {
  return `<button type="button" data-lesson="${action}"${primary ? ' class="th-primary"' : ''}>${label}</button>`;
}

export function mountTheory(root, {onFlight, onResult} = {}) {
  root.classList.add('fpv-theory');
  const key = 'fpv:theory:v1:' + location.pathname.replace(/[^/]+$/, '');
  let saved, persistent = true;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch { persistent = false; }
  let bank = null, pending = null;
  if (saved?.bank) {
    try { bank = validateBank(saved.bank); } catch { /* Discard an invalid bank without losing course progress. */ }
  }
  let questions = bank ? builtIn.concat(localItems(bank)) : builtIn;
  const byUnit = id => questions.filter(q => q.unit.id === id);
  const progress = new Map();
  for (const {id} of questions) {
    const last = saved?.answers?.[id];
    if (typeof last === 'boolean') progress.set(id, last);
  }
  const history = (Array.isArray(saved?.history) ? saved.history : []).filter(r =>
    r && typeof r.kind === 'string' && Object.hasOwn(heading, r.kind) && Number.isInteger(r.total) && r.total > 0 &&
    r.total <= builtIn.length+maxQuestions && Number.isInteger(r.correct) && r.correct >= 0 && r.correct <= r.total &&
    Number.isFinite(r.at) && Number.isFinite(new Date(r.at).getTime())
  ).slice(0,30);
  const countCorrect = qs => qs.filter(q => progress.get(q.id) === true).length;
  const wrong = () => questions.filter(q => progress.get(q.id) === false);
  const save = () => {
    try { localStorage.setItem(key, JSON.stringify({answers:Object.fromEntries(progress), history, bank})); }
    catch { persistent = false; }
  };
  const flightLinks = () => typeof onFlight === 'function' ? `
    <div class="th-actions">${button('flight/basic','基礎飛行 →')}${button('flight/advanced','進階飛行 →')}</div>` : '';
  const back = () => button('home','‹ 單元總覽');
  const render = (html, moveFocus = true) => {
    root.innerHTML = `<div class="th-page">${html}</div>`;
    if (moveFocus) {
      const target = root.querySelector('[data-step]');
      if (target) {
        target.tabIndex = -1;
        target.focus({preventScroll:true});
        const dialog = root.closest('dialog');
        if (dialog) dialog.scrollTop = 0;
        root.scrollTop = 0;
      }
    }
  };
  const home = (moveFocus = true) => {
    const misses = wrong().length;
    const correct = countCorrect(questions);
    render(`
      <div class="th-hero">
        <div>
          <div class="th-kicker">學習進度 · ${questions.length} 題</div>
          <h3 data-step>已答對 ${correct} 題</h3>
          <div class="th-progress" aria-hidden="true"><i style="width:${correct / questions.length * 100}%"></i></div>
          <p>${questions.length-progress.size} 題未作答 · ${misses} 題待複習</p>
        </div>
        <div class="th-actions">
          ${button('test/mixed','綜合測驗 · 8 題',true)}
          ${misses ? button('retry','錯題回練 · '+misses+' 題') : ''}
        </div>
      </div>
      <p class="th-disclaimer">原創模擬題，成績不具考照效力。臺灣 CAA 與中國大陸 CAAC 規定分開練習，實際飛行請查當地最新公告。</p>
      <div class="th-units">
        ${units.map((unit,i) => {
          const done = countCorrect(byUnit(unit.id));
          return `<section class="th-unit">
            <div class="th-row"><span class="th-kicker">0${i+1}　${unit.code}</span><small>${done} / ${unit.items.length} 答對</small></div>
            <h4>${unit.title}</h4><p>${unit.topic}</p>
            <div class="th-actions">${button('read/'+unit.id,'讀重點')}${button('practice/'+unit.id,'練習')}${button('test/'+unit.id,'測驗')}</div>
          </section>`;
        }).join('')}
        ${bank ? `<section class="th-unit">
          <div class="th-row"><span class="th-kicker">本機自訂</span><small>${countCorrect(byUnit('local'))} / ${bank.questions.length} 答對</small></div>
          <h4>${plain(bank.title)}</h4><p>獨立測驗 · 不列入內建綜合測驗</p>
          <div class="th-actions">${button('practice/local','練習')}${button('test/local','測驗')}</div>
        </section>` : ''}
      </div>
      <div class="th-row th-foot">
        ${flightLinks()}
        ${button('import',bank ? '管理自訂題庫' : '匯入 JSON 題庫')}
        ${history.length ? button('history','作答紀錄 · '+history.length+' 筆') : ''}
      </div>
      <small>${persistent ? '進度依各題最近一次完成的作答計算，保留本瀏覽器最近 30 次紀錄。' : '瀏覽器無法儲存紀錄，關閉教室後進度可能遺失。'}</small>
    `, moveFocus);
  };

  function showImport() {
    pending = null;
    const sample = encodeURIComponent(JSON.stringify(sampleBank,null,2));
    render(`
      <div class="th-row">${back()}<span class="th-kicker">自訂題庫</span></div>
      <h3 data-step>從這台裝置匯入題目</h3>
      <p>下載 JSON 範例，修改題目與解析後選取檔案。內容只由這個瀏覽器讀取，不會上傳。自訂題目獨立測驗，不列入內建綜合測驗。</p>
      <div class="th-actions">
        <a href="data:application/json;charset=utf-8,${sample}" download="fpv-questions.json">下載 JSON 範例 ↓</a>
      </div>
      <section class="th-note"><h4>每份 1 至 ${maxQuestions} 題，最大 128 KB</h4>
        <p>用 title 命名題庫，在 questions 陣列中填入題目 question、三個不同的選項 choices、正解 answer 和解析 explanation。正解用 1、2 或 3 表示選項順序。</p>
      </section>
      <label class="th-import">選取 JSON 檔案<input type="file" accept=".json,application/json" data-bank></label>
      <div class="th-preview" role="status"></div>
      ${bank ? `<small>目前使用「${plain(bank.title)}」。匯入新題庫會取代這份題庫與其答題進度，保留歷次分數與內建單元進度。</small>
        <details><summary>移除目前的自訂題庫</summary><p>會一併清除自訂題目的作答進度。</p>${button('remove','確認移除')}</details>` : ''}
    `);
  }
  function installBank(next) {
    for (const q of byUnit('local')) progress.delete(q.id);
    bank = next;
    pending = null;
    questions = bank ? builtIn.concat(localItems(bank)) : builtIn;
    save();
    home();
  }
  root.onchange = async event => {
    const input = event.target;
    if (!input.matches('[data-bank]')) return;
    const file = input.files?.[0];
    const preview = root.querySelector('.th-preview');
    pending = null;
    preview.textContent = '';
    if (!file) return;
    try {
      if (file.size > fileLimit) throw new Error('檔案超過 128 KB，請先拆成較小的題庫。');
      const text = await file.text();
      if (!root.contains(input) || input.files[0] !== file) return;
      pending = validateBank(JSON.parse(text.replace(/^\uFEFF/,'')));
      preview.innerHTML = `<div class="th-feedback th-ok"><strong>${plain(pending.title)} · ${pending.questions.length} 題</strong>
        <p>首題預覽　${plain(pending.questions[0].question)}</p>
        ${button('confirm',bank?'取代目前題庫':'加入理論教室',true)}</div>`;
    } catch (error) {
      if (!root.contains(input) || input.files[0] !== file) return;
      preview.textContent = error instanceof SyntaxError ? 'JSON 格式有誤，請對照範例檢查。' : error.message;
    }
  };
  const read = unit => {
    const refs = new Set(unit.items.map(item => item[1]));
    if (unit.id === 'caa' || unit.id === 'rescue') refs.add('portal');
    if (unit.id === 'caac') refs.add('cnRules');
    render(`
      <div class="th-row">${back()}<span class="th-kicker">${unit.code}　學習筆記</span></div>
      <h3 data-step>${unit.title}</h3>
      ${unit.notes.map(([title,txt]) => `<section class="th-note"><h4>${title}</h4><p>${txt}</p></section>`).join('')}
      <div class="th-refs">${[...refs].map(citation).join('')}</div>
      <div class="th-actions">${button('practice/'+unit.id,'逐題練習',true)}${button('test/'+unit.id,'單元測驗')}</div>
      <small>練習會即時說明，測驗會在全部答完後公布解析。</small>
    `);
  };
  const showHistory = () => render(`
    <div class="th-row">${back()}<span class="th-kicker">最近 ${history.length} 次</span></div>
    <h3 data-step>作答紀錄</h3>
    ${history.map(r => `<div class="th-record">
      <div><strong>${heading[r.kind]}${units.some(u => u.id === r.kind) ? (r.practice ? ' · 練習' : ' · 測驗') : ''}</strong>
      <small>${new Date(r.at).toLocaleString('zh-TW', {dateStyle:'short',timeStyle:'short'})}</small></div>
      <span>${r.correct} / ${r.total}　<b>${Math.round(100*r.correct/r.total)} 分</b></span></div>`).join('')}
  `);

  let run = null;
  function start(kind, practice) {
    const qs = kind === 'mixed' ? units.flatMap(u => shuffle(byUnit(u.id)).slice(0,2)) :
      kind === 'retry' ? wrong() : byUnit(kind);
    if (!qs.length) return home();
    run = {kind, practice, index:0,
      rows: shuffle(qs).map(q => ({q, order:shuffle([0,1,2]), chosen:null}))};
    ask();
  }
  function feedback({q,chosen}) {
    return `<div class="th-feedback ${chosen === 0 ? 'th-ok' : 'th-miss'}">
      <strong>${chosen === 0 ? '答對了' : '正解為「'+q.options[0]+'」'}</strong>
      <p>${q.why}</p>${citation(q.source)}
    </div>`;
  }
  function ask() {
    const {kind,index,rows,practice} = run;
    const {q,order,chosen} = rows[index];
    const answered = chosen !== null;
    const reveal = practice && answered;
    const last = index === rows.length-1;
    render(`
      <div class="th-row">${button('home','結束本輪')}<span class="th-kicker">${practice?'練習':'測驗'}　${index+1} / ${rows.length}</span></div>
      <div class="th-progress" aria-hidden="true"><i style="width:${100*(index+1)/rows.length}%"></i></div>
      <div class="th-kicker">${q.unit.code}　${q.unit.title}</div>
      <h3 data-step>${q.prompt}</h3>
      <div class="th-options">
        ${order.map((n,i) => `<button type="button" data-lesson="pick/${n}" aria-pressed="${chosen === n}" ${reveal?'disabled':''}
          class="${reveal && n === 0 ? 'th-ok' : reveal && chosen === n ? 'th-miss' : ''}">
          <b>${'ABC'[i]}</b><span>${q.options[n]}</span></button>`).join('')}
      </div>
      <div class="th-explain" aria-live="polite">${reveal ? feedback(rows[index]) : ''}</div>
      <div class="th-row th-foot"><small>${kind==='mixed'?'每個內建單元抽 2 題':practice?'逐題顯示解析':'交卷後顯示解析'}</small>
        <button type="button" class="th-primary" data-lesson="next" ${answered?'':'disabled'}>${last?'交卷看成績':'下一題 →'}</button>
      </div>
    `);
  }
  function choose(n) {
    const row = run.rows[run.index];
    if ((run.practice && row.chosen !== null) || !row.order.includes(n)) return;
    row.chosen = n;
    const next = root.querySelector('[data-lesson="next"]');
    next.disabled = false;
    const options = root.querySelectorAll('.th-options button');
    for (const option of options) {
      const value = Number(option.dataset.lesson.split('/')[1]);
      option.setAttribute('aria-pressed', String(value === n));
      if (run.practice) {
        option.disabled = true;
        if (value === 0) option.classList.add('th-ok');
        else if (value === n) option.classList.add('th-miss');
      }
    }
    if (run.practice) {
      root.querySelector('.th-explain').innerHTML = feedback(row);
      next.focus({preventScroll:true});
      root.querySelector('.th-explain').scrollIntoView({block:'nearest'});
    }
  }
  function finish() {
    const {rows,kind,practice} = run;
    run = null;
    const total = rows.length;
    const correct = rows.filter(row => row.chosen === 0).length;
    const score = Math.round(100*correct/total);
    for (const {q,chosen} of rows) progress.set(q.id, chosen === 0);
    history.unshift({at:Date.now(),kind,practice,correct,total});
    history.splice(30);
    save();
    const errors = rows.filter(row => row.chosen !== 0);
    render(`
      <div class="th-row">${back()}<span class="th-kicker">${heading[kind]}</span></div>
      <div class="th-hero th-finish">
        <div><h3 data-step>${score} 分</h3><p>答對 ${correct} / ${total} 題 · 本輪答錯 ${errors.length} 題</p></div>
        <div class="th-actions">
          ${wrong().length ? button('retry','複習所有錯題 · '+wrong().length,true) : ''}
          ${button('test/'+(kind==='retry'?'mixed':kind),kind==='retry'?'綜合測驗':'再測一次')}
        </div>
      </div>
      ${flightLinks()}
      <div class="th-kicker">逐題解析 · 錯題優先</div>
      ${[...errors,...rows.filter(row => row.chosen===0)].map(row => `
        <details ${row.chosen!==0?'open':''}>
          <summary><b>${row.chosen===0?'✓':'✕'} ${row.q.unit.code}</b> ${row.q.prompt}</summary>
          <p>你的回答為「${row.q.options[row.chosen]}」</p>${feedback(row)}
        </details>`).join('')}
    `);
    onResult?.({score,correct,total});
  }

  // Assign one delegated handler so re-opening the same dialog cannot multiply results.
  root.onclick = event => {
    const action = event.target.closest('[data-lesson]')?.dataset.lesson;
    if (!action) return;
    const [cmd,arg] = action.split('/');
    if (cmd === 'home') { run = null; home(); }
    else if (cmd === 'import') showImport();
    else if (cmd === 'confirm' && pending) installBank(pending);
    else if (cmd === 'remove') installBank(null);
    else if (cmd === 'history') showHistory();
    else if (cmd === 'read') read(units.find(u => u.id === arg));
    else if (cmd === 'practice' || cmd === 'test') start(arg,cmd === 'practice');
    else if (cmd === 'retry') start('retry',true);
    else if (cmd === 'flight') onFlight?.(arg);
    else if (cmd === 'pick' && run) choose(Number(arg));
    else if (cmd === 'next' && run && run.rows[run.index].chosen !== null) {
      if (++run.index === run.rows.length) finish();
      else ask();
    }
  };
  home(false);
}
