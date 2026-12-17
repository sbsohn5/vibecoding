/* =====================================================================
   Chinese Steps LMS · 사용성 평가 모듈 (eval-survey.js)
   - 접속:  https://chinese-steps-lms.vercel.app/?eval
   - 연구참여자: 대시보드를 쓰면서 상단 바에서 '설문 응답' → 사용성 평가 설문 제출
   - 연구자: '면담 기록' → Zoom 면담 가이드를 보며 질문별 응답 기록
   - 저장: 로그인한 계정의 학습 상태(S.evalUX)에 담겨 기존 /api/sync(action:'state')로
           Supabase에 저장됨 → 서버/DB 수정 없음
   - 관리자 페이지(#admin) 맨 아래에 '사용성 평가 결과' 섹션 + CSV/JSON 내보내기
   index.html의 메인 <script> 바로 뒤에 <script src="/eval-survey.js"></script> 한 줄 추가
   ===================================================================== */
(function () {
  'use strict';
  if (window.__EVUX) return; window.__EVUX = true;

  /* ---------- helpers ---------- */
  const TEST = !!window.EV_TEST;                       // true면 저장·전송 안 함 (미리보기용)
  const hasS = () => { try { return typeof S !== 'undefined' && S; } catch (e) { return false; } };
  const T = (ko, en) => (hasS() && S.lang && S.lang !== 'ko') ? en : ko;
  const h = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $e = (sel, root) => (root || document).querySelector(sel);
  const now = () => Date.now();
  const pad = n => String(n).padStart(2, '0');
  const fmtDT = t => { if (!t) return ''; const d = new Date(t); return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const fmtDur = s => { s = Math.max(0, Math.round(s || 0)); const m = Math.floor(s / 60); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m ${pad(s % 60)}s`; };
  const uid = () => now().toString(36) + Math.random().toString(36).slice(2, 6);
  const loggedIn = () => { try { return !(typeof canSync === 'function' && canSync()) || !!(hasS() && S.srvToken); } catch (e) { return hasS(); } };
  const myName = () => (hasS() && (S.name || '')) || '';
  const ss = { get(k, d) { try { const v = sessionStorage.getItem('evux-' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
               set(k, v) { try { sessionStorage.setItem('evux-' + k, JSON.stringify(v)); } catch (e) {} },
               del(k) { try { sessionStorage.removeItem('evux-' + k); } catch (e) {} } };

  /* ---------- 문항 ---------- */
  const scale = () => [T('전혀 그렇지 않다', 'Strongly disagree'), T('그렇지 않다', 'Disagree'), T('보통이다', 'Neutral'), T('그렇다', 'Agree'), T('매우 그렇다', 'Strongly agree')];
  const TECH = [
    ['해당 대시보드에서 제공하는 학습 정보의 양은 적절하다.', 'The amount of learning information provided by the dashboard is appropriate.'],
    ['해당 대시보드의 화면은 간결하고 보기 좋다.', 'The dashboard’s screens are simple and pleasant to look at.'],
    ['해당 대시보드의 글자 크기, 색, 배치는 읽기 편하다.', 'The font size, colors, and layout of the dashboard are easy to read.'],
    ['해당 대시보드의 메뉴, 아이콘, 버튼은 서로 명확하게 구분된다.', 'The menus, icons, and buttons of the dashboard are clearly distinguishable from one another.'],
    ['해당 대시보드의 사용 방법을 쉽게 알 수 있었다.', 'I could easily figure out how to use the dashboard.'],
    ['해당 대시보드에서 필요한 정보를 얻기 위해 조작하는 것은 어렵지 않았다.', 'It was not difficult to operate the dashboard to get the information I needed.'],
    ['해당 대시보드에서 원하는 정보를 쉽게 찾을 수 있었다.', 'I could easily find the information I wanted in the dashboard.'],
    ['메뉴나 아이콘을 누르면 예상했던 화면으로 이동했다.', 'When I clicked a menu or icon, I was taken to the screen I expected.'],
    ['내가 현재 어떤 메뉴나 버튼을 선택했는지 알 수 있었다.', 'I could tell which menu or button I had currently selected.'],
    ['아이콘과 메뉴를 보고 어떤 기능인지 예측할 수 있었다.', 'I could predict what an icon or menu would do by looking at it.']
  ];
  const PED = [
    ['해당 대시보드에 제시된 그래프와 수치가 무엇을 의미하는지 이해할 수 있었다.', 'I could understand what the graphs and figures shown in the dashboard mean.'],
    ['해당 대시보드는 학습 정보를 이해하기 쉬운 방식(그래프, 그림 등)으로 보여 준다.', 'The dashboard presents learning information in an easy-to-understand way (graphs, pictures, etc.).'],
    ['해당 대시보드를 통해 학습자가 자신의 학습 진행 상황을 확인할 수 있다.', 'Learners can check their own learning progress through the dashboard.'],
    ['해당 대시보드는 학습자에게 필요한 정보를 제공한다.', 'The dashboard provides the information learners need.'],
    ['해당 대시보드의 정보는 학습자가 자신의 학습을 돌아보는 데 도움이 된다.', 'The information in the dashboard helps learners reflect on their own learning.'],
    ['수업에서 해당 대시보드를 사용한다면, 수업과 학습 지도에 대시보드에서 제공하는 정보를 참고할 의향이 있다.', 'If I used this dashboard in class, I would be willing to refer to the information it provides for my teaching and learning guidance.'],
    ['해당 대시보드를 사용한다면, 대시보드의 정보를 보고 수업 방법이나 지도 계획을 바꿀 의향이 있다.', 'If I used this dashboard, I would be willing to change my teaching methods or instructional plans based on its information.']
  ];
  const OPEN = [
    ['해당 대시보드에서 가장 이해하기 어려운 정보는 무엇입니까? 그 이유도 함께 적어 주세요.', 'What information in the dashboard is the most difficult to understand? Please also explain why.'],
    ['해당 대시보드에서 가장 도움이 되는 정보는 무엇입니까? 그 이유도 함께 적어 주세요.', 'What information in the dashboard is the most helpful? Please also explain why.'],
    ['해당 대시보드와 관련하여 수정이 필요하다고 생각되는 사항이나 추가 의견이 있으면 적어 주세요. (2점 이하로 응답한 문항은 반드시 기술해 주세요.)', 'Please describe anything about the dashboard that you think needs to be revised, or any additional comments. (For any item you rated 2 or lower, be sure to explain.)']
  ];
  const DEGREES = [['bachelor', '대학교 졸업', 'Bachelor’s degree'], ['master', '석사', 'Master’s degree'], ['doctor', '박사', 'Doctoral degree']];
  const FREQS = [['rarely', '거의 안 씀', 'Rarely'], ['monthly', '월 1–2회', '1–2 times a month'], ['weekly', '주 1–2회', '1–2 times a week'], ['daily', '거의 매일', 'Almost every day']];
  const lab = (arr, k) => { const x = arr.find(a => a[0] === k); return x ? T(x[1], x[2]) : ''; };

  /* 면담 가이드 */
  const IV = [
    { id: 'intro', h: ['[1] 도입', '[1] Introduction'], sub: ['면담의 성격 및 규칙을 이해시키고, 녹음, 중단 가능을 안내한다.', 'Explain the purpose of the interview, the right to stop and the recording procedure.'],
      script: ['안녕하세요. 저는 오늘 면담을 진행할 서울대학교 연구원 ○○○입니다. 오늘 면담은 20분 정도 소요될 예정이며, 중국어 어휘 학습관리 대시보드 사용과 관련하여 몇 가지 질문을 준비하였습니다. 정답은 없으니 대시보드를 사용하면서 느낀 점과 생각을 자유롭게 말씀해 주세요. 언제든지 면담을 중단하실 수 있습니다. 면담 내용은 익명으로 처리하여 연구에만 활용하겠습니다. 기록을 위해 면담을 녹음해도 될까요?',
               'Hello, I’m ____, a researcher at Seoul National University. I’ll be conducting today’s interview. We’ll spend about 20 minutes discussing your experience with the Chinese vocabulary learning dashboard. There are no right or wrong answers. Please feel free to share your impressions. You may stop at any time. We’ll anonymize your responses and use them only for research. May I record this interview so I can accurately capture what you say?'],
      qs: [] , consent: true },
    { id: 'warm', h: ['[2] 라포 형성', '[2] Warm-up'], sub: ['긴장 완화', 'Help the participant feel at ease'],
      qs: [['warm1', '요즘 선생님 수업에서 학생들은 중국어 단어를 어떻게 익히고 있나요?', 'How have your students been learning Chinese vocabulary in class lately?'],
           ['warm2', '학생들은 한 번 틀린 중국어 단어를 보통 어떻게 복습하나요?', 'How do your students usually review Chinese words they got wrong the first time?']] },
    { id: 'q01', h: ['질문 01 · 대시보드 사용 전 경험', 'Q01 · Before using the dashboard'],
      qs: [['q01a', '평소 학생들이 중국어 어휘를 얼마나 익혔는지 어떻게 확인하시나요?', 'How do you usually check how well your students have learned Chinese vocabulary?'],
           ['q01b', '그 과정에서 파악하기 어려웠던 점은 무엇인가요?', 'What has been difficult to assess in that process?']] },
    { id: 'q02', h: ['질문 02 · 대시보드에 관한 전반적인 인식', 'Q02 · Overall impressions of the dashboard'],
      qs: [['q02', '대시보드에서 원하는 정보를 찾는 과정은 어떠셨나요? 설문에서 주신 점수와 관련해 편리하거나 혼란스러웠던 장면을 말씀해 주세요.', 'What was it like trying to find the information you wanted on the dashboard? Thinking about your survey ratings, could you describe a moment when something felt easy or confusing?']] },
    { id: 'q03', h: ['질문 03 · 자기조절학습 지원', 'Q03 · Support for self-regulated learning'],
      qs: [['q03', '이 대시보드는 중학생이 스스로 학습 목표를 세우고, 진행 상황을 점검하며, 학습 방법을 조정하는 데 얼마나 도움이 될 것 같나요? 어떤 부분에서 도움이 되거나 지원이 부족할지 화면을 예로 들어 말씀해 주세요.', 'How well do you think this dashboard would help middle school students set their own learning goals, monitor their progress, and adjust how they study? Could you use an example from the dashboard to explain where it might help or fall short?']] },
    { id: 'q04', h: ['질문 04 · 학습 정보의 해석과 수업 활용', 'Q04 · Interpreting learning data and using it in class'],
      qs: [['q04a', '학생들이 학습 과정에서 어떤 어려움을 겪고 있는지 파악하려면 대시보드에서 어떤 정보를 먼저 살펴보시겠어요?', 'What information on the dashboard would you look at first to see where students might be struggling?'],
           ['q04b', '수업을 준비할 때 이 정보를 어떻게 활용하실 수 있을까요?', 'How might you use this information when planning your next lesson?']] },
    { id: 'q05', h: ['질문 05 · 개선 방향', 'Q05 · Priorities for improvement'],
      qs: [['q05', '이 대시보드를 사용하기 위해 가장 먼저 개선할 부분은 무엇인가요? 그 이유를 구체적인 상황과 함께 말씀해 주세요.', 'What would you improve first to make the dashboard work for your class? Could you describe a situation that illustrates why?']] },
    { id: 'close', h: ['[4] 면담 종료 안내', '[4] Closing'],
      script: ['오늘 고생 많으셨습니다. 본 연구와 관련하여 궁금한 점이나 질문이 있을까요?', 'Thank you for your time today. Do you have any questions about the study?'],
      qs: [['closing', '참여자 질문 · 마무리 메모', 'Participant questions · closing notes']] }
  ];
  const IV_KEYS = IV.flatMap(s => s.qs.map(q => q[0]));
  const IV_LABEL = Object.fromEntries(IV.flatMap(s => s.qs.map(q => [q[0], q[1]])));
  const TIPS = [['한 번에 한 가지 질문하기', 'Ask one question at a time.', '한 번에 여러 가지 질문을 몰아서 묻지 않기', 'Asking several questions at once.'],
                ['정답이 없음을 상기시킬 것', 'Remind participants that there are no right or wrong answers.', '“도움이 되었죠?”와 같이 정답을 정하고 묻지 않기', 'Leading participants with questions such as “That was helpful, wasn’t it?”'],
                ['개방형으로 질문하기', 'Ask open-ended questions.', '“예/아니요”와 같이 답변하도록 요청하지 않기', 'Asking for a simple yes or no.'],
                ['면담 참여자의 침묵을 충분히 기다리기', 'Give participants time to think.', '면담 참여자가 침묵 시 곧바로 답변을 유도하지 않기', 'Prompting participants as soon as they pause.']];

  /* ---------- 상태 ---------- */
  const store = () => { if (!hasS()) return { submissions: [], interviews: [] }; S.evalUX = S.evalUX || {}; S.evalUX.submissions = S.evalUX.submissions || []; S.evalUX.interviews = S.evalUX.interviews || []; return S.evalUX; };
  function persistLocal() { if (TEST) return; try { if (typeof save === 'function') save(); } catch (e) {} }
  function persistSoon() { if (TEST) return; persistLocal(); try { if (typeof schedState === 'function') schedState(); } catch (e) {} }
  async function persistNow() {
    if (TEST) { await new Promise(r => setTimeout(r, 400)); return; }
    persistLocal();
    if (typeof canSync === 'function' && !canSync()) return;
    if (!S.srvToken) throw Object.assign(new Error(T('로그인이 필요해요.', 'Please log in first.')), { status: 401 });
    await api({ action: 'state', id: srvId(), token: S.srvToken, data: stateData() });
    try { stDirty = false; } catch (e) {}
  }
  const logAct = d => { if (TEST) return; try { if (typeof logEv === 'function') logEv('act', d); } catch (e) {} };

  // 평가 세션: { mode:'survey'|'interview', startedAt, trail:[] }
  let SES = ss.get('ses', null);
  const setSes = v => { SES = v; v ? ss.set('ses', v) : ss.del('ses'); };

  // 평가 중 화면 이동 기록 (기존 logEv를 감싸서 view 이동만 따로 수집)
  try {
    if (typeof logEv === 'function') {
      const _logEv = logEv;
      logEv = function (t, d) { try { if (SES && (t === 'view' || t === 'act') && !String(d || '').startsWith('evux')) { SES.trail = (SES.trail || []).concat([{ at: now(), t, d: String(d == null ? '' : d).slice(0, 40) }]).slice(-400); ss.set('ses', SES); } } catch (e) {} return _logEv.apply(this, arguments); };
    }
  } catch (e) {}

  /* ---------- 스타일 ---------- */
  const css = `
  .ev-bar{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:9000;display:flex;align-items:center;gap:6px;padding:6px 6px 6px 14px;border-radius:999px;background:var(--navy,#1F2247);color:#fff;box-shadow:0 8px 24px -8px rgba(20,20,35,.45);font-size:13px;font-weight:700;max-width:calc(100vw - 20px)}
  .ev-bar .dot{width:8px;height:8px;border-radius:50%;background:#7CE0A8;box-shadow:0 0 0 3px rgba(124,224,168,.25);flex:none}
  .ev-bar .tm{font-variant-numeric:tabular-nums;opacity:.75;font-weight:600;margin-right:4px}
  .ev-bar button{border:0;border-radius:999px;padding:7px 12px;font:inherit;font-size:12.5px;cursor:pointer;background:rgba(255,255,255,.12);color:#fff;white-space:nowrap}
  .ev-bar button.go{background:var(--pri,#4048D6)}
  .ev-bar button:hover{filter:brightness(1.1)}
  .ev-menu{position:fixed;top:54px;left:50%;transform:translateX(-50%);z-index:9001;background:var(--surface,#fff);border:1px solid var(--line,#E7E2DA);border-radius:14px;box-shadow:var(--shadow);padding:6px;min-width:220px}
  .ev-menu button{display:block;width:100%;text-align:left;border:0;background:none;padding:10px 12px;border-radius:10px;font:inherit;font-size:14px;color:var(--ink,#34343C);cursor:pointer}
  .ev-menu button:hover{background:var(--surface2,#F8F6F2)}
  .ev-scrim{position:fixed;inset:0;z-index:9500;background:rgba(31,34,71,.35);display:flex;align-items:flex-end;justify-content:center}
  @media(min-width:640px){.ev-scrim{align-items:center}}
  .ev-sheet{background:var(--bg,#F4F2EE);width:100%;max-width:520px;border-radius:22px 22px 0 0;padding:22px 20px 20px;max-height:92vh;overflow:auto}
  @media(min-width:640px){.ev-sheet{border-radius:22px}}
  .ev-sheet h2{font-size:21px;margin:0 0 6px;color:var(--ink)}
  .ev-opt{display:block;width:100%;text-align:left;background:var(--surface,#fff);border:1.5px solid var(--line,#E7E2DA);border-radius:16px;padding:14px 16px;margin-top:10px;cursor:pointer;font:inherit;color:var(--ink)}
  .ev-opt b{display:block;font-size:15.5px;margin-bottom:3px}
  .ev-opt span{font-size:13px;color:var(--muted)}
  .ev-opt.on{border-color:var(--pri);background:var(--pri-soft,#EDEEFC)}
  .ev-note{background:var(--surface,#fff);border-radius:14px;padding:12px 14px;font-size:13px;line-height:1.6;color:var(--ink2);margin-top:12px}
  .ev-warn{background:var(--honey-soft,#F8EFD9);border:1px solid var(--honey-line,#EBD6A4);color:#7a5a12}
  .ev-row{display:flex;gap:8px;margin-top:16px}.ev-row>*{flex:1}
  .ev-page{position:fixed;inset:0;z-index:9400;background:var(--bg,#F4F2EE);overflow:auto;-webkit-overflow-scrolling:touch}
  .ev-wrap{max-width:680px;margin:0 auto;padding:18px 16px 120px}
  .ev-top{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;color:var(--muted);margin-bottom:10px}
  .ev-close{border:1px solid var(--line);background:var(--surface);border-radius:10px;padding:7px 12px;font:inherit;font-size:13px;font-weight:700;color:var(--ink);cursor:pointer}
  .ev-h1{font-size:24px;font-weight:800;margin:4px 0 6px;color:var(--ink)}
  .ev-lead{font-size:13.5px;color:var(--ink2);line-height:1.65;margin:0 0 12px}
  .ev-tabs{display:flex;gap:6px;overflow-x:auto;padding:2px 0 10px;position:sticky;top:0;background:var(--bg);z-index:2}
  .ev-tab{flex:none;border:1.5px solid var(--line);background:var(--surface);border-radius:12px;padding:8px 12px;font:inherit;font-size:13px;font-weight:700;color:var(--ink2);cursor:pointer}
  .ev-tab.on{border-color:var(--ink);color:var(--ink)}
  .ev-tab .n{font-weight:600;color:var(--muted);margin-left:4px;font-size:12px}
  .ev-tab.done .n{color:var(--sage)}
  .ev-prog{height:6px;border-radius:6px;background:var(--line);overflow:hidden;margin:0 0 14px}
  .ev-prog i{display:block;height:100%;background:var(--pri);border-radius:6px;transition:width .2s}
  .ev-card{background:var(--surface,#fff);border-radius:var(--r,18px);box-shadow:var(--shadow);padding:16px;margin-bottom:12px;border:1.5px solid transparent}
  .ev-card.miss{border-color:var(--coral-line,#F1C3B5);background:#fffaf8}
  .ev-q{font-size:15px;font-weight:700;line-height:1.5;color:var(--ink);margin:0 0 12px}
  .ev-q small{display:block;font-weight:600;color:var(--muted);font-size:12px;margin-bottom:3px}
  .ev-lk{display:grid;grid-template-columns:repeat(5,1fr);gap:6px}
  .ev-lk button{border:1.5px solid var(--line);background:var(--surface);border-radius:12px;padding:9px 2px 7px;font:inherit;cursor:pointer;color:var(--ink);min-height:58px}
  .ev-lk button b{display:block;font-size:16px}
  .ev-lk button span{display:block;font-size:10.5px;color:var(--muted);line-height:1.25;margin-top:2px}
  .ev-lk button.on{background:var(--pri);border-color:var(--pri);color:#fff}
  .ev-lk button.on span{color:rgba(255,255,255,.85)}
  .ev-lk button.on.low{background:var(--coral,#D2654B);border-color:var(--coral)}
  .ev-f{display:block;margin-bottom:14px}
  .ev-f>span{display:block;font-size:13.5px;font-weight:700;color:var(--ink);margin-bottom:6px}
  .ev-f>span em{font-style:normal;color:var(--coral);margin-left:2px}
  .ev-in,.ev-ta{width:100%;box-sizing:border-box;border:1.5px solid var(--line);background:var(--surface);border-radius:12px;padding:11px 12px;font:inherit;font-size:14.5px;color:var(--ink)}
  .ev-in:focus,.ev-ta:focus{outline:none;border-color:var(--pri)}
  .ev-ta{min-height:110px;resize:vertical;line-height:1.6}
  .ev-chips{display:flex;flex-wrap:wrap;gap:6px}
  .ev-chips button{border:1.5px solid var(--line);background:var(--surface);border-radius:999px;padding:8px 13px;font:inherit;font-size:13.5px;font-weight:600;color:var(--ink2);cursor:pointer}
  .ev-chips button.on{border-color:var(--pri);background:var(--pri-soft);color:var(--pri-d,#2F36B0)}
  .ev-foot{position:fixed;left:0;right:0;bottom:0;z-index:9410;background:linear-gradient(to top,var(--bg) 70%,rgba(244,242,238,0));padding:14px 16px 18px}
  .ev-foot .in{max-width:680px;margin:0 auto;display:flex;gap:8px}.ev-foot .in>*{flex:1}
  .ev-err{color:var(--coral);font-size:13px;font-weight:600;min-height:18px;margin:2px 0 6px}
  .ev-hint{font-size:12.5px;color:var(--muted);line-height:1.55}
  .ev-script{background:var(--pri-soft);border-left:3px solid var(--pri);border-radius:0 12px 12px 0;padding:10px 12px;font-size:13.5px;line-height:1.7;color:var(--ink2);margin:0 0 12px}
  .ev-sec{font-size:16px;font-weight:800;margin:0 0 2px;color:var(--ink)}
  .ev-sub{font-size:12.5px;color:var(--muted);margin:0 0 10px}
  .ev-tips{width:100%;border-collapse:collapse;font-size:12.5px}
  .ev-tips td,.ev-tips th{border-top:1px solid var(--line);padding:7px 6px;text-align:left;vertical-align:top;line-height:1.5}
  .ev-tips th{color:var(--muted);font-weight:700}
  .ev-meta{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .ev-chk{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;color:var(--ink);margin-top:4px}
  .ev-chk input{width:18px;height:18px;accent-color:var(--pri)}
  .ev-done{text-align:center;padding:40px 10px}
  .ev-done .e{font-size:54px}
  .ev-list button{display:flex;justify-content:space-between;width:100%;border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:10px 12px;margin-top:6px;font:inherit;font-size:13.5px;cursor:pointer;color:var(--ink)}
  /* admin */
  .evA{margin-top:28px}
  .evA h2{font-size:20px;margin:0 0 4px}
  .evA .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:12px 0}
  .evA .kpi{background:var(--surface);border-radius:14px;padding:12px 14px;box-shadow:var(--shadow)}
  .evA .kpi b{display:block;font-size:24px;font-weight:800;color:var(--ink)}
  .evA .kpi span{font-size:12px;color:var(--muted)}
  .evA .tools{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0 12px}
  .evA .tools button{border:1.5px solid var(--line);background:var(--surface);border-radius:10px;padding:7px 11px;font:inherit;font-size:13px;font-weight:700;color:var(--ink2);cursor:pointer}
  .evA .tools button.on{border-color:var(--ink);color:var(--ink)}
  .evA .tools .sp{flex:1}
  .evA table{width:100%;border-collapse:collapse;font-size:13px}
  .evA th,.evA td{padding:8px 6px;border-top:1px solid var(--line);text-align:left;vertical-align:top}
  .evA th{font-size:12px;color:var(--muted);font-weight:700;white-space:nowrap}
  .evA td:nth-child(2){min-width:170px}
  .evA .bar{position:relative;height:8px;border-radius:8px;background:var(--line);min-width:80px}
  .evA .bar i{position:absolute;left:0;top:0;bottom:0;border-radius:8px;background:var(--pri)}
  .evA .bar i.lo{background:var(--coral)}
  .evA .num{font-variant-numeric:tabular-nums;font-weight:700;white-space:nowrap}
  .evA tr.click{cursor:pointer}.evA tr.click:hover td{background:var(--surface2)}
  .evA .det{background:var(--surface2);border-radius:12px;padding:12px;font-size:13px;line-height:1.6}
  .evA .det h4{margin:10px 0 4px;font-size:13px}
  .evA .det p{margin:0 0 6px;white-space:pre-wrap}
  .evA .pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:700;background:var(--pri-soft);color:var(--pri-d)}
  .evA .pill.lo{background:var(--coral-soft);color:var(--coral)}
  .evA .scroll{overflow-x:auto}
  `;
  const st = document.createElement('style'); st.id = 'evux-css'; st.textContent = css; document.head.appendChild(st);

  /* ---------- DOM 레이어 ---------- */
  const root = document.createElement('div'); root.id = 'evux'; document.body.appendChild(root);
  const slot = id => { let el = document.getElementById(id); if (!el) { el = document.createElement('div'); el.id = id; root.appendChild(el); } return el; };
  const clear = id => { const el = document.getElementById(id); if (el) el.innerHTML = ''; };
  const lockScroll = on => { document.documentElement.style.overflow = on ? 'hidden' : ''; };

  /* =========================== 시작 시트 =========================== */
  let pick = 'survey';
  function startSheet() {
    const li = loggedIn();
    slot('ev-start').innerHTML = `<div class="ev-scrim" data-ev="scrimStart"><div class="ev-sheet" data-ev-stop>
      <h2>${T('사용성 평가 참여', 'Join the usability evaluation')}</h2>
      <p class="ev-hint" style="margin:0">${T('로그인한 계정으로 대시보드를 쓰면서 바로 평가해요. 응답은 로그인한 이름(연구참여자 ID)으로 관리자 페이지에 저장돼요.', 'Evaluate while using the dashboard with your account. Responses are saved to the admin page under your login name (participant ID).')}</p>
      <button class="ev-opt ${pick === 'survey' ? 'on' : ''}" data-ev="pick" data-v="survey"><b>${T('연구참여자 · 사용성 평가 설문', 'Participant · Usability questionnaire')}</b><span>${T('대시보드를 약 20분 직접 써 본 뒤 설문에 응답해요 · 응답 10~15분', 'Use the dashboard for ~20 min, then answer · 10–15 min')}</span></button>
      <button class="ev-opt ${pick === 'interview' ? 'on' : ''}" data-ev="pick" data-v="interview"><b>${T('연구자 · 면담 기록', 'Researcher · Interview notes')}</b><span>${T('Zoom 면담 가이드를 보며 질문별 응답을 기록해요 · 약 20분', 'Follow the Zoom interview guide and take notes per question · ~20 min')}</span></button>
      ${li ? `<div class="ev-note">${pick === 'survey'
        ? T(`<b>평가 순서</b> ① 위쪽 평가 바가 켜진 채로 대시보드를 약 20분 써 보세요 → ② 바의 <b>설문 응답</b>을 눌러 응답 → ③ 제출. 누른 화면의 순서와 사용 시간도 함께 기록돼요.<br><span class="ev-hint">연구참여자 ID: <b>${h(myName() || '—')}</b></span>`,
            `<b>Steps</b> ① Use the dashboard for ~20 minutes with the bar on top → ② tap <b>Answer survey</b> → ③ submit. The screens you visit and time spent are recorded too.<br><span class="ev-hint">Participant ID: <b>${h(myName() || '—')}</b></span>`)
        : T('면담 중 질문별로 메모하고 <b>저장</b>하면 관리자 페이지에 쌓여요. 면담 대상자 ID에 참여자의 로그인 이름을 적으면 설문 결과와 함께 볼 수 있어요.', 'Take notes per question and <b>save</b>; notes collect on the admin page. Enter the interviewee’s login name to see it next to their survey.')}</div>`
      : `<div class="ev-note ev-warn">${T('먼저 이름과 비밀번호로 로그인해 주세요. 로그인하면 평가를 시작할 수 있어요. (평가 모드는 유지돼요)', 'Please log in with your name and password first. The evaluation will be ready after login.')}</div>`}
      <div class="ev-row"><button class="btn sec" data-ev="closeStart">${T('닫기', 'Close')}</button><button class="btn pri" data-ev="begin" ${li ? '' : 'disabled style="opacity:.45"'}>${T('평가 시작', 'Start')}</button></div>
    </div></div>`;
  }

  /* =========================== 평가 바 =========================== */
  let barTimer = null, nudged = ss.get('nudged', false), menuOpen = false;
  function bar() {
    if (!SES) { clear('ev-bar'); clearInterval(barTimer); barTimer = null; return; }
    const el = slot('ev-bar');
    const sec = (now() - SES.startedAt) / 1000;
    el.innerHTML = `<div class="ev-bar"><span class="dot"></span><span>${SES.mode === 'survey' ? T('사용성 평가', 'Usability test') : T('면담', 'Interview')}</span><span class="tm" id="ev-tm">${fmtDur(sec)}</span>
      ${SES.mode === 'survey' ? `<button class="go" data-ev="openSurvey">${T('설문 응답', 'Answer survey')}</button>` : `<button class="go" data-ev="openInterview">${T('면담 기록', 'Interview notes')}</button>`}
      <button data-ev="menu" aria-label="menu">···</button></div>
      ${menuOpen ? `<div class="ev-menu">
        ${SES.mode === 'survey' ? `<button data-ev="openInterview">🎙️ ${T('면담 기록 열기', 'Open interview notes')}</button>` : `<button data-ev="openSurvey">📝 ${T('설문 열기', 'Open questionnaire')}</button>`}
        <button data-ev="endEval">⏹ ${T('평가 모드 끝내기', 'End evaluation mode')}</button></div>` : ''}`;
    if (!barTimer) barTimer = setInterval(() => {
      const t = document.getElementById('ev-tm'); if (!SES) return;
      const s = (now() - SES.startedAt) / 1000; if (t) t.textContent = fmtDur(s);
      if (SES.mode === 'survey' && !nudged && s > 20 * 60 && !document.getElementById('ev-survey-page')) {
        nudged = true; ss.set('nudged', true);
        toastEv(T('20분이 지났어요. 위쪽 ‘설문 응답’을 눌러 응답해 주세요.', '20 minutes passed. Tap “Answer survey” at the top.'));
      }
    }, 1000);
  }
  function toastEv(msg) { try { if (typeof toast === 'function') return toast(msg); } catch (e) {} alert(msg); }

  /* =========================== 설문 =========================== */
  const blankDraft = () => ({ round: '', pid: myName(), grade: '', degree: '', years: '', freq: '', apps: '', tech: Array(TECH.length).fill(0), ped: Array(PED.length).fill(0), open: ['', '', ''], openedAt: now() });
  let D = null, tab = 0, showMiss = false, sent = null;
  function draft() { const s = store(); if (!s.draft) s.draft = blankDraft(); D = s.draft; if (!D.pid) D.pid = myName(); return D; }
  const lowItems = () => [...D.tech.map((v, i) => v && v <= 2 ? `T${i + 1}` : null), ...D.ped.map((v, i) => v && v <= 2 ? `P${i + 1}` : null)].filter(Boolean);
  function missing() {
    const m = { info: [], tech: [], ped: [], open: [] };
    if (!D.round) m.info.push('round'); if (!String(D.pid).trim()) m.info.push('pid'); if (!String(D.grade).trim()) m.info.push('grade');
    if (!D.degree) m.info.push('degree'); if (String(D.years).trim() === '') m.info.push('years'); if (!D.freq) m.info.push('freq');
    D.tech.forEach((v, i) => { if (!v) m.tech.push(i); }); D.ped.forEach((v, i) => { if (!v) m.ped.push(i); });
    if (!D.open[0].trim()) m.open.push(0); if (!D.open[1].trim()) m.open.push(1);
    if (lowItems().length && !D.open[2].trim()) m.open.push(2);
    return m;
  }
  const answered = () => [D.round, D.pid, D.grade, D.degree, D.years, D.freq].filter(x => String(x).trim() !== '').length + D.tech.filter(Boolean).length + D.ped.filter(Boolean).length + D.open.slice(0, 2).filter(x => x.trim()).length;
  const TOTAL = 6 + TECH.length + PED.length + 2;

  function likert(group, i, v) {
    return `<div class="ev-lk">${scale().map((l, k) => `<button class="${v === k + 1 ? 'on' : ''} ${k < 2 ? 'low' : ''}" data-ev="lk" data-g="${group}" data-i="${i}" data-v="${k + 1}"><b>${k + 1}</b><span>${l}</span></button>`).join('')}</div>`;
  }
  function chips(field, opts) { return `<div class="ev-chips">${opts.map(o => `<button class="${D[field] === o[0] ? 'on' : ''}" data-ev="chip" data-f="${field}" data-v="${o[0]}">${T(o[1], o[2])}</button>`).join('')}</div>`; }
  function surveyTabs(m) {
    const tabs = [[T('참여자 정보', 'Participant info'), 6 - m.info.length, 6], [T('기술 사용성', 'Technological'), TECH.length - m.tech.length, TECH.length], [T('교육 사용성', 'Pedagogical'), PED.length - m.ped.length, PED.length], [T('개방형', 'Open-ended'), m.open.length ? 0 : 1, 1]];
    return `<div class="ev-tabs">${tabs.map((t, i) => `<button class="ev-tab ${tab === i ? 'on' : ''} ${t[1] >= t[2] ? 'done' : ''}" data-ev="tab" data-v="${i}">${i + 1}. ${t[0]}<span class="n">${i === 3 ? (t[1] ? '✓' : '') : `${t[1]}/${t[2]}`}</span></button>`).join('')}</div>`;
  }
  function surveyBody(m) {
    const miss = (cond) => showMiss && cond ? 'miss' : '';
    if (tab === 0) {
      const f = (k, label, inner, req = true) => `<div class="ev-card ${miss(m.info.includes(k))}"><label class="ev-f" style="margin:0"><span>${label}${req ? '<em>*</em>' : ''}</span>${inner}</label></div>`;
      return `
        <div class="ev-card"><p class="ev-lead" style="margin:0">${T('본 설문은 중학생의 자기조절학습을 지원하는 중국어 어휘 학습관리 대시보드의 사용성을 확인하기 위한 것입니다. 대시보드를 약 20분간 직접 사용해 본 뒤, 사용 경험을 바탕으로 응답해 주세요. 정답은 없으며, 응답은 실명 대신 연구참여자 ID로 기록되고 연구 목적으로만 사용됩니다. 연구 결과에는 개인을 식별할 수 있는 정보가 기재 및 활용되지 않습니다. 언제든 사용성 평가를 그만둘 수 있습니다. 예상 소요 시간은 10~15분 내외입니다.',
          'This questionnaire evaluates the usability of a Chinese vocabulary learning management dashboard that supports middle school students’ self-regulated learning. Please use the dashboard for about 20 minutes, then answer based on your experience. There are no right or wrong answers. Responses are recorded under a participant ID instead of your real name and used for research only. No personally identifiable information will be included in the results. You may stop at any time. It takes about 10–15 minutes.')}</p></div>
        ${f('round', T('평가 회차', 'Evaluation round'), `<div class="ev-chips">${[['1', T('1차', '1st')], ['2', T('2차', '2nd')]].map(o => `<button class="${D.round === o[0] ? 'on' : ''}" data-ev="chip" data-f="round" data-v="${o[0]}">${o[1]}</button>`).join('')}</div>`)}
        ${f('pid', T('연구참여자 ID', 'Participant ID'), `<input class="ev-in" data-ev-in="pid" value="${h(D.pid)}" maxlength="30" placeholder="${T('로그인할 때 사용한 이름', 'The name you used to log in')}"><div class="ev-hint mt8" style="margin-top:6px">${T('로그인할 때 사용한 이름이 자동으로 들어가요.', 'Filled in with your login name.')}</div>`)}
        ${f('grade', T('담당 학년', 'Grades you currently teach'), `<input class="ev-in" data-ev-in="grade" value="${h(D.grade)}" maxlength="30" placeholder="${T('예: 1, 2학년', 'e.g. Grade 1, 2')}">`)}
        ${f('degree', T('최종 학력', 'Highest degree earned'), chips('degree', DEGREES))}
        ${f('years', T('관련 분야 경력 (교직/실무, 년)', 'Teaching/professional experience (years)'), `<input class="ev-in" data-ev-in="years" value="${h(D.years)}" inputmode="decimal" maxlength="6" placeholder="${T('예: 5', 'e.g. 5')}" style="max-width:160px">`)}
        ${f('freq', T('학습 앱·온라인 학습 사이트를 사용하는 빈도', 'How often you use learning apps or online learning sites'), chips('freq', FREQS))}
        ${f('apps', T('사용한 학습 앱·온라인 학습 사이트의 이름', 'Names of learning apps or sites you have used'), `<input class="ev-in" data-ev-in="apps" value="${h(D.apps)}" maxlength="200" placeholder="${T('예: 클래스카드, 듀오링고', 'e.g. Duolingo, Quizlet')}">`, false)}`;
    }
    if (tab === 1 || tab === 2) {
      const g = tab === 1 ? 'tech' : 'ped', items = tab === 1 ? TECH : PED, mm = tab === 1 ? m.tech : m.ped;
      return `<p class="ev-hint" style="margin:0 0 10px">${T('1: 전혀 그렇지 않다 · 2: 그렇지 않다 · 3: 보통이다 · 4: 그렇다 · 5: 매우 그렇다<br>2점 이하로 응답한 문항은 ‘개방형 문항’ 3번에 의견을 적어 주세요.', '1: Strongly disagree · 2: Disagree · 3: Neutral · 4: Agree · 5: Strongly agree<br>For any item rated 2 or lower, please comment in open-ended question 3.')}</p>
        ${items.map((q, i) => `<div class="ev-card ${miss(mm.includes(i))}" id="ev-${g}-${i}"><p class="ev-q"><small>${tab === 1 ? T('기술 관련 사용성', 'Technological') : T('교육 관련 사용성', 'Pedagogical')} ${i + 1}</small>${T(q[0], q[1])}</p>${likert(g, i, D[g][i])}</div>`).join('')}`;
    }
    const low = lowItems();
    return `<p class="ev-hint" style="margin:0 0 10px">${T('화면 이름이 기억나지 않으면 보았던 숫자, 그림, 버튼을 적어도 좋습니다. 해당 사항이 없다면 ‘없음’이라고 적어 주세요.', 'If you can’t remember a screen’s name, describe the numbers, pictures, or buttons you saw. If nothing applies, write “None”.')}</p>
      ${OPEN.map((q, i) => `<div class="ev-card ${miss(m.open.includes(i))}"><label class="ev-f" style="margin:0"><span>${i + 1}. ${T(q[0], q[1])}${i < 2 || low.length ? '<em>*</em>' : ''}</span>
        ${i === 2 && low.length ? `<div class="ev-hint" style="margin-bottom:6px;color:var(--coral)">${T('2점 이하 문항', 'Items rated ≤ 2')}: <b>${low.map(x => x.replace('T', T('기술 ', 'Tech ')).replace('P', T('교육 ', 'Ped '))).join(', ')}</b></div>` : ''}
        <textarea class="ev-ta" data-ev-in="open" data-i="${i}" maxlength="3000" placeholder="${i === 2 ? T('예시: 원하는 정보를 찾으려고 했는데, 어느 메뉴를 눌러야 할지 잘 모르겠어요. ~게 수정하면 좋을 것 같아요.', 'Example: I tried to find the information I wanted, but I wasn’t sure which menu to click. It would be better if ~.') : ''}">${h(D.open[i])}</textarea></label></div>`).join('')}`;
  }
  function surveyPage(keepScroll) {
    const el = slot('ev-survey'); const pg = $e('#ev-survey-page'); const y = keepScroll && pg ? pg.scrollTop : 0;
    if (sent) {
      el.innerHTML = `<div class="ev-page" id="ev-survey-page"><div class="ev-wrap"><div class="ev-done"><div class="e">🎉</div><h2 class="ev-h1">${T('응답해 주셔서 감사합니다.', 'Thank you for your responses.')}</h2>
        <p class="ev-lead">${T(`${h(sent.pid)}님의 ${sent.round}차 응답이 저장됐어요. (${fmtDT(sent.submittedAt)})`, `Your round ${sent.round} response was saved as ${h(sent.pid)}. (${fmtDT(sent.submittedAt)})`)}</p>
        <div class="ev-row" style="max-width:380px;margin:20px auto 0"><button class="btn sec" data-ev="closeSurvey">${T('대시보드로 돌아가기', 'Back to dashboard')}</button><button class="btn pri" data-ev="endEval">${T('평가 마치기', 'Finish')}</button></div></div></div></div>`;
      lockScroll(true); return;
    }
    draft(); const m = missing(); const pct = Math.round(answered() / TOTAL * 100);
    el.innerHTML = `<div class="ev-page" id="ev-survey-page"><div class="ev-wrap">
      <div class="ev-top"><span>${T('사용성 평가', 'Usability evaluation')} · ${h(D.pid || myName() || '—')}</span><button class="ev-close" data-ev="closeSurvey">${T('앱 보기', 'View app')} ✕</button></div>
      <div class="ev-h1">${T('대시보드 사용성 평가 설문', 'Dashboard Usability Questionnaire')}</div>
      <div class="ev-prog"><i style="width:${pct}%"></i></div>
      ${surveyTabs(m)}
      ${surveyBody(m)}
    </div></div>
    <div class="ev-foot"><div class="in" style="flex-direction:column;gap:0"><div class="ev-err" id="ev-err"></div><div style="display:flex;gap:8px">
      ${tab > 0 ? `<button class="btn sec" style="flex:1" data-ev="prev">← ${T('이전', 'Back')}</button>` : ''}
      ${tab < 3 ? `<button class="btn pri" style="flex:2" data-ev="next">${T('다음', 'Next')} →</button>` : `<button class="btn pri" style="flex:2" data-ev="submit" id="ev-submit">${T('제출하기', 'Submit')}</button>`}
    </div></div></div>`;
    lockScroll(true);
    const npg = $e('#ev-survey-page'); if (npg) npg.scrollTop = y;
  }
  function openSurvey() { menuOpen = false; bar(); sent = null; tab = ss.get('tab', 0); showMiss = false; draft(); if (!D.openedAt) D.openedAt = now(); surveyPage(); }
  function closeSurvey() { clear('ev-survey'); lockScroll(false); persistSoon(); sent = null; }
  async function submit() {
    draft(); const m = missing();
    if (m.info.length + m.tech.length + m.ped.length + m.open.length) {
      showMiss = true; tab = m.info.length ? 0 : m.tech.length ? 1 : m.ped.length ? 2 : 3; ss.set('tab', tab); surveyPage();
      const n = m.info.length + m.tech.length + m.ped.length + m.open.length;
      const err = $e('#ev-err'); if (err) err.textContent = (m.open.includes(2) && n === 1) ? T('2점 이하 문항이 있어요. 개방형 3번에 이유를 적어 주세요.', 'You rated some items ≤ 2. Please explain in open-ended question 3.') : T(`아직 응답하지 않은 항목이 ${n}개 있어요.`, `${n} item(s) still need an answer.`);
      const first = $e('.ev-card.miss'); if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const btn = $e('#ev-submit'); if (btn) { btn.disabled = true; btn.textContent = T('저장하는 중…', 'Saving…'); }
    const s = store(); const t = now();
    const rec = Object.assign({}, D, { id: uid(), account: myName(), submittedAt: t, startedAt: SES ? SES.startedAt : null, useSec: SES ? Math.round(((D.openedAt || t) - SES.startedAt) / 1000) : null, totalSec: SES ? Math.round((t - SES.startedAt) / 1000) : null, trail: SES ? (SES.trail || []).slice(-400) : [], lang: hasS() ? S.lang || 'ko' : 'ko', v: 1 });
    rec.pid = String(rec.pid).trim(); rec.years = String(rec.years).trim();
    s.submissions.push(rec); const prevDraft = s.draft; delete s.draft;
    try {
      await persistNow(); logAct('evuxSubmit'); sent = rec; ss.del('tab'); surveyPage();
    } catch (e) {
      s.submissions.pop(); s.draft = prevDraft; D = prevDraft;
      if (btn) { btn.disabled = false; btn.textContent = T('다시 제출하기', 'Submit again'); }
      const err = $e('#ev-err'); if (err) err.textContent = e.status === 401 ? T('로그인이 만료됐어요. 다시 로그인한 뒤 제출해 주세요. (응답은 이 기기에 남아 있어요)', 'Login expired. Log in again and submit. (Your answers are kept on this device.)') : T('저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.', 'Could not save. Check your connection and try again.') + ` (${h(e.message || '')})`;
      persistLocal();
    }
  }

  /* =========================== 면담 기록 =========================== */
  let IVD = null, ivSaved = false;
  const blankIv = () => ({ id: uid(), date: new Date().toISOString().slice(0, 10), place: 'Zoom meeting', interviewee: '', interviewer: myName(), consent: false, notes: {}, memo: '', timerStart: null, timerAcc: 0, createdAt: now() });
  function ivDraft() { const s = store(); if (!s.ivDraft) s.ivDraft = blankIv(); IVD = s.ivDraft; return IVD; }
  const ivElapsed = () => (IVD.timerAcc || 0) + (IVD.timerStart ? (now() - IVD.timerStart) / 1000 : 0);
  let ivTick = null;
  function ivPage(keepScroll) {
    ivDraft(); const el = slot('ev-iv'); const pg = $e('#ev-iv-page'); const y = keepScroll && pg ? pg.scrollTop : 0;
    const s = store(); const past = s.interviews.slice().reverse();
    el.innerHTML = `<div class="ev-page" id="ev-iv-page"><div class="ev-wrap">
      <div class="ev-top"><span>${T('면담 기록', 'Interview notes')} · ${T('면담자', 'Interviewer')} ${h(IVD.interviewer || '—')}</span><button class="ev-close" data-ev="closeIv">${T('앱 보기', 'View app')} ✕</button></div>
      <div class="ev-h1">${T('중국어 어휘 학습관리 대시보드 면담', 'Chinese Vocabulary Learning Dashboard – Interview')}</div>
      <p class="ev-lead">${T('면담 중에 질문별로 응답 요지를 기록하세요. 입력 내용은 자동으로 임시 저장되고, <b>면담 저장</b>을 누르면 관리자 페이지에 쌓여요.', 'Note the gist of each answer during the interview. Drafts autosave; press <b>Save interview</b> to send it to the admin page.')}</p>
      <div class="ev-card">
        <div class="ev-meta">
          <label class="ev-f"><span>${T('면담 일시', 'Date')}</span><input class="ev-in" type="date" data-ev-iv="date" value="${h(IVD.date)}"></label>
          <label class="ev-f"><span>${T('면담 장소', 'Location')}</span><input class="ev-in" data-ev-iv="place" value="${h(IVD.place)}"></label>
          <label class="ev-f"><span>${T('면담 대상자 ID', 'Interviewee ID')}<em style="color:var(--coral)">*</em></span><input class="ev-in" data-ev-iv="interviewee" value="${h(IVD.interviewee)}" placeholder="${T('참여자의 로그인 이름', 'Participant’s login name')}"></label>
          <label class="ev-f"><span>${T('면담자', 'Interviewer')}</span><input class="ev-in" data-ev-iv="interviewer" value="${h(IVD.interviewer)}"></label>
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <span class="num" style="font-size:22px;font-weight:800;font-variant-numeric:tabular-nums" id="ev-ivt">${fmtDur(ivElapsed())}</span>
          <button class="btn ${IVD.timerStart ? 'sec' : 'pri'} sm" data-ev="ivTimer">${IVD.timerStart ? T('일시정지', 'Pause') : (IVD.timerAcc ? T('이어서 재기', 'Resume') : T('면담 시작 (타이머)', 'Start timer'))}</button>
          <span class="ev-hint">${T('목표 약 20분', 'Target ~20 min')}</span>
        </div>
      </div>
      <details class="ev-card"><summary style="cursor:pointer;font-weight:700;font-size:14px">${T('[붙임 1] 면담 진행 간 권장사항 및 유의사항', 'Appendix 1. Interview guidelines')}</summary>
        <table class="ev-tips" style="margin-top:8px"><tr><th>${T('권장사항', 'Recommended')}</th><th>${T('유의사항', 'Avoid')}</th></tr>${TIPS.map(r => `<tr><td>${T(r[0], r[1])}</td><td>${T(r[2], r[3])}</td></tr>`).join('')}</table></details>
      ${IV.map(sec => `<div class="ev-card">
        <p class="ev-sec">${T(sec.h[0], sec.h[1])}</p>${sec.sub ? `<p class="ev-sub">${T(sec.sub[0], sec.sub[1])}</p>` : '<div style="height:8px"></div>'}
        ${sec.script ? `<div class="ev-script">${T(sec.script[0], sec.script[1])}</div>` : ''}
        ${sec.consent ? `<label class="ev-chk"><input type="checkbox" data-ev-iv="consent" ${IVD.consent ? 'checked' : ''}> ${T('녹음 동의를 받았어요', 'Consent to record obtained')}</label>` : ''}
        ${sec.qs.map(q => `<label class="ev-f" style="margin-top:10px"><span style="font-weight:600;line-height:1.55">${q[0] === 'closing' ? '' : '– '}${T(q[1], q[2])}</span><textarea class="ev-ta" data-ev-ivn="${q[0]}" placeholder="${T('응답 요지 · 인상적인 발언 · 화면 예시', 'Gist · notable quotes · screen examples')}">${h(IVD.notes[q[0]] || '')}</textarea></label>`).join('')}
      </div>`).join('')}
      <div class="ev-card"><label class="ev-f" style="margin:0"><span>${T('면담자 메모 (관찰, 비언어적 반응 등)', 'Interviewer memo (observations, non-verbal cues)')}</span><textarea class="ev-ta" data-ev-iv="memo">${h(IVD.memo || '')}</textarea></label></div>
      ${past.length ? `<div class="ev-card ev-list"><p class="ev-sec" style="font-size:14px">${T('이 계정에서 저장한 면담', 'Interviews saved from this account')}</p>${past.map(x => `<button data-ev="ivLoad" data-id="${x.id}"><span>${h(x.interviewee || '—')} · ${h(x.date)}</span><span class="ev-hint">${T('불러오기', 'Open')}</span></button>`).join('')}</div>` : ''}
    </div></div>
    <div class="ev-foot"><div class="in" style="flex-direction:column;gap:0"><div class="ev-err" id="ev-err">${ivSaved ? `<span style="color:var(--sage)">✓ ${T('저장됐어요', 'Saved')}</span>` : ''}</div><div style="display:flex;gap:8px">
      <button class="btn sec" style="flex:1" data-ev="ivNew">${T('새 면담', 'New')}</button>
      <button class="btn pri" style="flex:2" data-ev="ivSave" id="ev-ivsave">${T('면담 저장', 'Save interview')}</button></div></div></div>`;
    lockScroll(true);
    const npg = $e('#ev-iv-page'); if (npg) npg.scrollTop = y;
    clearInterval(ivTick); ivTick = setInterval(() => { const t = $e('#ev-ivt'); if (!t) { clearInterval(ivTick); return; } t.textContent = fmtDur(ivElapsed()); }, 1000);
  }
  function openInterview() { menuOpen = false; bar(); ivSaved = false; ivPage(); }
  function closeIv() { clear('ev-iv'); lockScroll(false); clearInterval(ivTick); persistSoon(); }
  async function ivSave() {
    ivDraft(); const err = $e('#ev-err');
    if (!String(IVD.interviewee).trim()) { if (err) err.textContent = T('면담 대상자 ID를 적어 주세요.', 'Enter the interviewee ID.'); const i = $e('[data-ev-iv="interviewee"]'); if (i) { i.focus(); i.scrollIntoView({ block: 'center' }); } return; }
    const btn = $e('#ev-ivsave'); if (btn) { btn.disabled = true; btn.textContent = T('저장하는 중…', 'Saving…'); }
    const s = store(); const rec = Object.assign({}, IVD, { notes: Object.assign({}, IVD.notes), durSec: Math.round(ivElapsed()), savedAt: now(), account: myName(), v: 1 });
    delete rec.timerStart; delete rec.timerAcc;
    const idx = s.interviews.findIndex(x => x.id === rec.id); const prev = idx >= 0 ? s.interviews[idx] : null;
    if (idx >= 0) s.interviews[idx] = rec; else s.interviews.push(rec);
    try { await persistNow(); logAct('evuxInterview'); ivSaved = true; ivPage(true); }
    catch (e) {
      if (idx >= 0) s.interviews[idx] = prev; else s.interviews.pop();
      if (btn) { btn.disabled = false; btn.textContent = T('다시 저장', 'Save again'); }
      if (err) err.textContent = T('저장하지 못했어요. 연결이나 로그인을 확인해 주세요.', 'Could not save. Check connection/login.') + ` (${h(e.message || '')})`;
    }
  }

  /* =========================== 이벤트 =========================== */
  let inTimer = null;
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.matches('[data-ev-in]')) {
      draft(); const k = t.getAttribute('data-ev-in');
      if (k === 'open') D.open[+t.dataset.i] = t.value; else D[k] = t.value;
      const bar = $e('.ev-prog i'); if (bar) bar.style.width = Math.round(answered() / TOTAL * 100) + '%';
    } else if (t.matches('[data-ev-iv]')) { ivDraft(); const k = t.getAttribute('data-ev-iv'); IVD[k] = t.type === 'checkbox' ? t.checked : t.value; ivSaved = false; }
    else if (t.matches('[data-ev-ivn]')) { ivDraft(); IVD.notes[t.getAttribute('data-ev-ivn')] = t.value; ivSaved = false; }
    else return;
    clearTimeout(inTimer); inTimer = setTimeout(persistLocal, 800);
  }, true);
  document.addEventListener('change', e => { if (e.target.matches('[data-ev-iv="consent"]')) { ivDraft(); IVD.consent = e.target.checked; persistLocal(); } }, true);

  document.addEventListener('click', e => {
    const a = e.target.closest('[data-ev]');
    if (!a) { if (menuOpen && !e.target.closest('.ev-menu')) { menuOpen = false; bar(); } return; }
    const act = a.getAttribute('data-ev');
    if (act === 'scrimStart') { if (e.target === a) { clear('ev-start'); } return; }
    e.preventDefault(); e.stopPropagation();
    switch (act) {
      case 'pick': pick = a.dataset.v; startSheet(); break;
      case 'closeStart': clear('ev-start'); break;
      case 'begin': if (!loggedIn()) return; clear('ev-start'); setSes({ mode: pick, startedAt: now(), trail: [] }); nudged = false; ss.set('nudged', false); logAct('evuxStart:' + pick); bar();
        toastEv(pick === 'survey' ? T('사용성 평가를 시작했어요. 대시보드를 써 본 뒤 위쪽 ‘설문 응답’을 눌러 주세요.', 'Evaluation started. Use the dashboard, then tap “Answer survey” at the top.') : T('면담 기록을 시작해요.', 'Starting interview notes.'));
        if (pick === 'interview') openInterview(); break;
      case 'menu': menuOpen = !menuOpen; bar(); break;
      case 'openSurvey': clear('ev-iv'); openSurvey(); break;
      case 'openInterview': clear('ev-survey'); openInterview(); break;
      case 'closeSurvey': closeSurvey(); break;
      case 'closeIv': closeIv(); break;
      case 'endEval': menuOpen = false; closeSurvey(); closeIv(); logAct('evuxEnd'); setSes(null); bar(); stripEvalParam(); break;
      case 'tab': tab = +a.dataset.v; ss.set('tab', tab); surveyPage(); break;
      case 'prev': tab = Math.max(0, tab - 1); ss.set('tab', tab); surveyPage(); break;
      case 'next': tab = Math.min(3, tab + 1); ss.set('tab', tab); surveyPage(); break;
      case 'lk': { draft(); const g = a.dataset.g, i = +a.dataset.i, v = +a.dataset.v; D[g][i] = v; persistLocal(); surveyPage(true);
        const nxt = document.getElementById(`ev-${g}-${i + 1}`); if (nxt && !D[g][i + 1]) { const pg = $e('#ev-survey-page'); const r = nxt.getBoundingClientRect(); if (pg && r.top > innerHeight * .62) pg.scrollBy({ top: r.top - innerHeight * .3, behavior: 'smooth' }); } break; }
      case 'chip': draft(); D[a.dataset.f] = D[a.dataset.f] === a.dataset.v ? '' : a.dataset.v; persistLocal(); surveyPage(true); break;
      case 'submit': submit(); break;
      case 'ivTimer': ivDraft(); if (IVD.timerStart) { IVD.timerAcc = ivElapsed(); IVD.timerStart = null; } else IVD.timerStart = now(); persistLocal(); ivPage(true); break;
      case 'ivSave': ivSave(); break;
      case 'ivNew': { const s = store(); s.ivDraft = blankIv(); ivSaved = false; persistLocal(); ivPage(); break; }
      case 'ivLoad': { const s = store(); const x = s.interviews.find(z => z.id === a.dataset.id); if (x) { s.ivDraft = Object.assign({}, x, { notes: Object.assign({}, x.notes), timerStart: null, timerAcc: x.durSec || 0 }); ivSaved = true; ivPage(); } break; }
      default: if (act.startsWith('adm')) admAct(act, a);
    }
  }, true);

  function stripEvalParam() { try { const u = new URL(location.href); if (u.searchParams.has('eval')) { u.searchParams.delete('eval'); history.replaceState(null, '', u.pathname + (u.search || '') + u.hash); } } catch (e) {} }

  /* =========================== 관리자 =========================== */
  let AF = { round: 'all', open: null, tab: 'survey' };
  function collect() {
    let rows = []; try { rows = (typeof adminData === 'function') ? adminData() : []; } catch (e) { rows = []; }
    const subs = [], ivs = [];
    rows.forEach(r => { const ux = r.state && r.state.evalUX; if (!ux) return; const acct = r.ko || r.en || r.id;
      (ux.submissions || []).forEach(x => subs.push(Object.assign({ _acct: acct, _lid: r.id }, x)));
      (ux.interviews || []).forEach(x => ivs.push(Object.assign({ _acct: acct, _lid: r.id }, x))); });
    subs.sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0)); ivs.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    return { subs, ivs };
  }
  const avg = a => { const v = a.filter(x => x > 0); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const f2 = v => v == null ? '–' : v.toFixed(2);
  function admSection() {
    const { subs, ivs } = collect();
    const list = AF.round === 'all' ? subs : subs.filter(s => s.round === AF.round);
    const techM = TECH.map((_, i) => avg(list.map(s => s.tech[i]))), pedM = PED.map((_, i) => avg(list.map(s => s.ped[i])));
    const tAll = avg(list.map(s => avg(s.tech) || 0)), pAll = avg(list.map(s => avg(s.ped) || 0));
    const people = new Set(subs.map(s => s.pid || s._acct)).size;
    const itemRow = (lbl, q, m, i, g) => { const sd = (() => { const v = list.map(s => s[g][i]).filter(Boolean); if (v.length < 2) return null; const mu = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / (v.length - 1)); })();
      const lowN = list.filter(s => s[g][i] && s[g][i] <= 2).length;
      return `<tr><td class="num">${lbl}</td><td>${h(T(q[0], q[1]))}</td><td style="width:110px"><div class="bar"><i class="${m != null && m < 3 ? 'lo' : ''}" style="width:${m ? (m / 5 * 100) : 0}%"></i></div></td><td class="num">${f2(m)}</td><td class="num">${sd == null ? '–' : sd.toFixed(2)}</td><td class="num">${lowN ? `<span class="pill lo">${lowN}</span>` : '0'}</td></tr>`; };
    const detail = s => `<tr><td colspan="8"><div class="det">
        <div>${T('담당 학년', 'Grade')}: <b>${h(s.grade)}</b> · ${T('최종 학력', 'Degree')}: <b>${h(lab(DEGREES, s.degree))}</b> · ${T('경력', 'Experience')}: <b>${h(s.years)}${T('년', ' yrs')}</b> · ${T('앱 사용 빈도', 'App use')}: <b>${h(lab(FREQS, s.freq))}</b>${s.apps ? ` · ${T('사용 앱', 'Apps')}: <b>${h(s.apps)}</b>` : ''}</div>
        <div style="margin-top:6px">${T('기술', 'Tech')} : ${s.tech.map((v, i) => `<span class="pill ${v <= 2 ? 'lo' : ''}">T${i + 1} ${v}</span>`).join(' ')}</div>
        <div style="margin-top:4px">${T('교육', 'Ped')} : ${s.ped.map((v, i) => `<span class="pill ${v <= 2 ? 'lo' : ''}">P${i + 1} ${v}</span>`).join(' ')}</div>
        ${OPEN.map((q, i) => `<h4>${i + 1}. ${h(T(q[0], q[1]))}</h4><p>${h(s.open[i] || '–')}</p>`).join('')}
        ${s.trail && s.trail.length ? `<h4>${T('평가 중 이동한 화면', 'Screens visited during evaluation')} (${s.trail.filter(x => x.t === 'view').length})</h4><p class="ev-hint">${s.trail.filter(x => x.t === 'view').map(x => `${new Date(x.at).toTimeString().slice(0, 5)} ${h(viewName(x.d))}`).join(' → ') || '–'}</p>` : ''}
        ${(() => { const iv = ivs.filter(v => sameId(v.interviewee, s.pid) || sameId(v.interviewee, s._acct)); return iv.length ? `<h4>🎙️ ${T('면담 기록 있음', 'Interview on file')}: ${iv.map(v => h(v.date)).join(', ')}</h4>` : ''; })()}
      </div></td></tr>`;
    const ivDetail = v => { const sv = subs.filter(s => sameId(v.interviewee, s.pid) || sameId(v.interviewee, s._acct));
      return `<tr><td colspan="6"><div class="det">
        <div>${T('장소', 'Location')}: <b>${h(v.place)}</b> · ${T('녹음 동의', 'Consent')}: <b>${v.consent ? '✓' : '✗'}</b> · ${T('소요', 'Duration')}: <b>${fmtDur(v.durSec)}</b> · ${T('기록 계정', 'Account')}: <b>${h(v._acct)}</b></div>
        ${sv.length ? `<div style="margin-top:6px">${T('이 참여자의 설문', 'This participant’s survey')}: ${sv.map(s => `<span class="pill">${s.round}${T('차', '')} · ${T('기술', 'T')} ${f2(avg(s.tech))} · ${T('교육', 'P')} ${f2(avg(s.ped))}</span>`).join(' ')}</div>` : ''}
        ${IV_KEYS.map(k => `<h4>${h(T(IV_LABEL[k], IV_LABEL[k]))}</h4><p>${h((v.notes || {})[k] || '–')}</p>`).join('')}
        ${v.memo ? `<h4>${T('면담자 메모', 'Memo')}</h4><p>${h(v.memo)}</p>` : ''}
      </div></td></tr>`; };
    return `<section class="evA card" id="evA" style="padding:18px">
      <h2 class="display">📋 ${T('사용성 평가 결과', 'Usability evaluation results')}</h2>
      <p class="muted" style="font-size:13px;margin:0">${T('참여자가 <b>?eval</b> 링크에서 제출한 설문과 연구자가 저장한 면담 기록이에요.', 'Questionnaires submitted via the <b>?eval</b> link and interview notes saved by researchers.')} <span class="ev-hint">${h(location.origin)}/?eval</span></p>
      <div class="tools" style="margin-top:12px">
        <button class="${AF.tab === 'survey' ? 'on' : ''}" data-ev="admTab" data-v="survey">${T('설문', 'Questionnaire')} (${subs.length})</button>
        <button class="${AF.tab === 'iv' ? 'on' : ''}" data-ev="admTab" data-v="iv">${T('면담', 'Interviews')} (${ivs.length})</button>
        <span class="sp"></span>
        <button data-ev="admCsv">⬇ ${T('설문 CSV', 'Survey CSV')}</button><button data-ev="admIvCsv">⬇ ${T('면담 CSV', 'Interview CSV')}</button><button data-ev="admJson">⬇ JSON</button>
      </div>
      ${AF.tab === 'survey' ? `
        <div class="tools">${[['all', T('전체', 'All')], ['1', T('1차', 'Round 1')], ['2', T('2차', 'Round 2')]].map(o => `<button class="${AF.round === o[0] ? 'on' : ''}" data-ev="admRound" data-v="${o[0]}">${o[1]}</button>`).join('')}</div>
        <div class="grid">
          <div class="kpi"><b>${list.length}</b><span>${T('응답 수', 'Responses')}</span></div>
          <div class="kpi"><b>${people}</b><span>${T('참여자 수 (전체)', 'Participants (all)')}</span></div>
          <div class="kpi"><b>${f2(tAll)}</b><span>${T('기술 사용성 평균 (5점)', 'Technological mean (/5)')}</span></div>
          <div class="kpi"><b>${f2(pAll)}</b><span>${T('교육 사용성 평균 (5점)', 'Pedagogical mean (/5)')}</span></div>
        </div>
        ${list.length ? `
        <div class="scroll"><table><tr><th>${T('참여자 ID', 'ID')}</th><th>${T('회차', 'Round')}</th><th>${T('제출', 'Submitted')}</th><th>${T('사용 시간', 'Use time')}</th><th>${T('기술', 'Tech')}</th><th>${T('교육', 'Ped')}</th><th>${T('2점 이하', '≤2')}</th><th></th></tr>
          ${list.map(s => { const lo = [...s.tech, ...s.ped].filter(v => v && v <= 2).length; return `<tr class="click" data-ev="admOpen" data-id="${s.id}"><td><b>${h(s.pid)}</b>${sameId(s.pid, s._acct) ? '' : `<div class="ev-hint">${T('계정', 'acct')}: ${h(s._acct)}</div>`}</td><td>${h(s.round)}${T('차', '')}</td><td class="num">${fmtDT(s.submittedAt)}</td><td class="num">${s.useSec != null ? fmtDur(s.useSec) : '–'}</td><td class="num">${f2(avg(s.tech))}</td><td class="num">${f2(avg(s.ped))}</td><td>${lo ? `<span class="pill lo">${lo}</span>` : '0'}</td><td>${AF.open === s.id ? '▲' : '▼'}</td></tr>${AF.open === s.id ? detail(s) : ''}`; }).join('')}
        </table></div>
        <h3 style="font-size:15px;margin:20px 0 4px">${T('문항별 평균', 'Item means')}</h3>
        <div class="scroll"><table><tr><th>#</th><th>${T('기술 관련 사용성', 'Technological usability')}</th><th></th><th>M</th><th>SD</th><th>≤2</th></tr>${TECH.map((q, i) => itemRow('T' + (i + 1), q, techM[i], i, 'tech')).join('')}</table></div>
        <div class="scroll" style="margin-top:10px"><table><tr><th>#</th><th>${T('교육 관련 사용성', 'Pedagogical usability')}</th><th></th><th>M</th><th>SD</th><th>≤2</th></tr>${PED.map((q, i) => itemRow('P' + (i + 1), q, pedM[i], i, 'ped')).join('')}</table></div>`
        : `<p class="muted" style="font-size:13px">${T('아직 제출된 설문이 없어요.', 'No responses yet.')}</p>`}`
      : (ivs.length ? `<div class="scroll"><table><tr><th>${T('대상자', 'Interviewee')}</th><th>${T('일시', 'Date')}</th><th>${T('면담자', 'Interviewer')}</th><th>${T('소요', 'Duration')}</th><th>${T('저장', 'Saved')}</th><th></th></tr>
          ${ivs.map(v => `<tr class="click" data-ev="admOpen" data-id="${v.id}"><td><b>${h(v.interviewee)}</b></td><td class="num">${h(v.date)}</td><td>${h(v.interviewer)}</td><td class="num">${fmtDur(v.durSec)}</td><td class="num">${fmtDT(v.savedAt)}</td><td>${AF.open === v.id ? '▲' : '▼'}</td></tr>${AF.open === v.id ? ivDetail(v) : ''}`).join('')}</table></div>`
        : `<p class="muted" style="font-size:13px">${T('아직 저장된 면담이 없어요.', 'No interviews yet.')}</p>`)}
    </section>`;
  }
  const sameId = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase() && String(a || '').trim() !== '';
  const viewName = v => { try { return typeof VIEW_N === 'function' ? VIEW_N(v) : v; } catch (e) { return v; } };
  function rerenderAdm() { const el = document.getElementById('evA'); if (el) el.outerHTML = admSection(); }
  function download(name, text, type) { const b = new Blob([text], { type }); const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(u); a.remove(); }, 500); }
  const csvCell = v => { const s = String(v == null ? '' : v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const stamp = () => new Date().toISOString().slice(0, 10);
  function admAct(act, a) {
    if (act === 'admTab') { AF.tab = a.dataset.v; AF.open = null; rerenderAdm(); }
    else if (act === 'admRound') { AF.round = a.dataset.v; AF.open = null; rerenderAdm(); }
    else if (act === 'admOpen') { AF.open = AF.open === a.dataset.id ? null : a.dataset.id; rerenderAdm(); }
    else if (act === 'admCsv') {
      const { subs } = collect();
      const head = ['participant_id', 'account', 'round', 'submitted_at', 'use_time_sec', 'total_time_sec', 'grade', 'degree', 'experience_years', 'app_use_freq', 'apps_used', ...TECH.map((_, i) => 'T' + (i + 1)), ...PED.map((_, i) => 'P' + (i + 1)), 'tech_mean', 'ped_mean', 'open1_difficult', 'open2_helpful', 'open3_revise', 'screens_visited'];
      const rows = subs.map(s => [s.pid, s._acct, s.round, fmtDT(s.submittedAt), s.useSec, s.totalSec, s.grade, s.degree, s.years, s.freq, s.apps, ...s.tech, ...s.ped, f2(avg(s.tech)), f2(avg(s.ped)), s.open[0], s.open[1], s.open[2], (s.trail || []).filter(x => x.t === 'view').map(x => viewName(x.d)).join(' > ')]);
      download(`usability_survey_${stamp()}.csv`, '\uFEFF' + [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
    } else if (act === 'admIvCsv') {
      const { ivs } = collect();
      const head = ['interviewee', 'date', 'place', 'interviewer', 'consent', 'duration_sec', 'saved_at', 'account', ...IV_KEYS, 'memo'];
      const rows = ivs.map(v => [v.interviewee, v.date, v.place, v.interviewer, v.consent ? 'Y' : 'N', v.durSec, fmtDT(v.savedAt), v._acct, ...IV_KEYS.map(k => (v.notes || {})[k] || ''), v.memo || '']);
      download(`interviews_${stamp()}.csv`, '\uFEFF' + [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
    } else if (act === 'admJson') {
      download(`usability_eval_${stamp()}.json`, JSON.stringify(collect(), null, 2), 'application/json');
    }
  }
  // 기존 관리자 화면(vAdmin) 뒤에 결과 섹션을 붙임
  try {
    if (typeof vAdmin === 'function') {
      const _vAdmin = vAdmin;
      vAdmin = function () { const html = _vAdmin.apply(this, arguments); try { if (typeof adminOk === 'function' && adminOk()) return html + admSection(); } catch (e) {} return html; };
      if (location.hash === '#admin' && typeof render === 'function') { try { render(); } catch (e) {} }
    }
  } catch (e) { console.warn('[evux] admin hook failed', e); }

  /* =========================== 시작 =========================== */
  const wantEval = new URLSearchParams(location.search).has('eval');
  window.addEventListener('hashchange', () => { if (location.hash === '#admin') { clear('ev-survey'); clear('ev-iv'); clear('ev-start'); lockScroll(false); clear('ev-bar'); } else if (SES) bar(); });
  if (SES && location.hash !== '#admin') { bar(); }
  else if (wantEval && location.hash !== '#admin') {
    startSheet();
    // 로그인 전이면 로그인될 때까지 시트 상태를 갱신
    if (!loggedIn()) { const iv = setInterval(() => { if (loggedIn()) { clearInterval(iv); if (document.querySelector('#ev-start .ev-sheet')) startSheet(); } }, 1200); }
  }
  window.EVUX = { openSurvey, openInterview, start: () => startSheet(), collect, version: 1 };
})();
