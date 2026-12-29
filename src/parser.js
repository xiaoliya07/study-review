const questionMark = /^\s*(?:第\s*(\d+)\s*题|\((\d+)\)|【(\d+)】|(\d+)\s*[.、．)）:：])\s*/;
const optionMark = /(^|\s|[;；])(?:\(([A-H])\)|【([A-H])】|([A-H])[.、．)）:：])\s*/gi;
const answerLabel = /(?:【\s*(?:参考|正确)?答案\s*】\s*:?[ \t]*|(?:参考|正确)?答案[ \t]*:[ \t]*)/;
const keyHeading = /^(?:【\s*)?(?:参考|正确)?答案(汇总|表|及解析)?(?:\s*】)?\s*(?::\s*(.*))?$/;
const inlineKeyHeading = /^(?:【\s*)?(?:参考|正确)?答案(?:汇总|表|及解析)?(?:\s*】)?\s*:?\s*(?=\d|\(\d)(.+)$/;
const sectionHeading = /^(?:导论|绪论|引言|逐题简析|答案解析)$|^第[一二三四五六七八九十百\d]+[章节篇](?:\s|[:、]|$)/;
const listedKey = /(?:^|[\s,、;])(?:\((\d+)\)|【(\d+)】|(?:第\s*)?(\d+)(?:\s*题)?\s*[.、:)])\s*([A-H]+)(?=$|[\s,、;。])/gi;
const answerValue = /^\(?([A-H]+(?:[ \t,、/;]+[A-H]+)*)\)?[ \t]*(?:$|[.、:。;])[ \t]*/i;
const explanationMark = /(?:【(?:答案)?解析】\s*[:：]?|(?:答案)?解析\s*[:：])\s*/;
export const answerLetters = (text) => [...new Set(text.normalize('NFKC').toUpperCase().match(/[A-H]/g) || [])].sort();

export function parseQuestions(source) {
  const lines = source.replace(/\r\n?/g, '\n').normalize('NFKC').split('\n');
  const blocks = [];
  const keys = new Map();
  let block;
  let keySection = false;
  for (const raw of lines) {
    const line = raw.trim().replace(/^#{1,6}\s+/, '').replace(/\*\*/g, '');
    if (!line) continue;
    const heading = keyHeading.exec(line);
    const inlineHeading = inlineKeyHeading.exec(line);
    if (heading && (heading[1] || !line.includes(':'))) {
      keySection = true;
      if (!heading[2]) continue;
    }
    const keyLine = inlineHeading?.[1] || heading?.[2] || line;
    const range = /^(\d+)\s*[-–—~至]\s*(\d+)\s*[:.、]\s*([A-H\s,、/]+)$/i.exec(keyLine);
    if (range) {
      const first = Number(range[1]);
      const count = Number(range[2]) - first + 1;
      const packed = range[3].trim().toUpperCase();
      const groups = packed.split(/[\s,、/]+/);
      const answers = groups.length === count ? groups : packed.replace(/[^A-H]/g, '').split('');
      if (count === answers.length) answers.forEach((value, i) => keys.set(first + i, value));
      keySection = true;
      continue;
    }
    const listed = [...keyLine.matchAll(listedKey)];
    const isKeyList = listed.length && !keyLine.replace(listedKey, '').replace(/[\s,、;。]/g, '');
    if (isKeyList) {
      for (const [, parenthesized, bracketed, numbered, answer] of listed) {
        keys.set(Number(parenthesized || bracketed || numbered), answer.toUpperCase());
      }
      if (inlineHeading) keySection = true;
      continue;
    }
    if (keySection) continue;
    if (sectionHeading.test(line)) {
      block = undefined;
      continue;
    }
    const number = questionMark.exec(line);
    if (number || !block) {
      block = { number: number ? Number(number.slice(1).find(Boolean)) : blocks.length + 1, lines: [] };
      blocks.push(block);
    }
    block.lines.push(number ? line.slice(number[0].length) : line);
  }
  return blocks.flatMap(({ number, lines: content }) => {
    let body = content.join('\n');
    const explanation = explanationMark.exec(body);
    const note = explanation ? body.slice(explanation.index + explanation[0].length).trim() : '';
    if (explanation) body = body.slice(0, explanation.index);
    const answer = answerLabel.exec(body);
    let suppliedAnswer = '';
    if (answer) {
      const start = answer.index + answer[0].length;
      const end = body.indexOf('\n', start);
      suppliedAnswer = body.slice(start, end === -1 ? body.length : end).trim();
      body = body.slice(0, answer.index) + (end === -1 ? '' : body.slice(end));
    }
    const options = [...body.matchAll(optionMark)];
    let stem = body.slice(0, options[0]?.index ?? body.length).trim();
    const embedded = /\(([A-H]{1,8})\)\s*$/i.exec(stem);
    if (embedded) stem = stem.slice(0, embedded.index).trim();
    const choices = options.map((match, index) => ({
      key: (match[2] || match[3] || match[4]).toUpperCase(),
      text: body.slice(match.index + match[0].length, options[index + 1]?.index ?? body.length).trim(),
    }));
    const letterAnswer = answerValue.exec(suppliedAnswer)?.[1];
    const matchingChoices = choices.filter(choice => choice.text === suppliedAnswer);
    const explicitAnswer = letterAnswer ? answerLetters(letterAnswer).join('') :
      matchingChoices.length === 1 ? matchingChoices[0].key : suppliedAnswer;
    return stem && choices.length ? [{
      number, stem, choices,
      answer: explicitAnswer || keys.get(number) || embedded?.[1] || '',
      explanation: note,
    }] : [];
  });
}

export function validDraft(item) {
  const letters = answerLetters(item.answer);
  return Boolean(item.stem.trim() && item.choices.length >= 2 && item.choices.every(choice => choice.text.trim()) &&
    new Set(item.choices.map(choice => choice.key)).size === item.choices.length &&
    letters.length && /^[A-Ha-h\s、,，/]+$/.test(item.answer.normalize('NFKC')) &&
    letters.every(letter => item.choices.some(choice => choice.key === letter)));
}

function spreadsheetText(sheets) {
  return sheets.map(rows => {
    const getHeader = row => row.map(cell => String(cell ?? '').trim().normalize('NFKC'));
    const stemAt = getHeader(rows[0] || []).findIndex(cell => /^(?:题目|题干|问题|题目内容)$/.test(cell));
    if (stemAt === -1) return rows.map(row => row.filter(cell => cell !== '').join(' ')).join('\n');
    const header = getHeader(rows[0]);
    const answerAt = header.findIndex(cell => /^(?:正确|参考)?答案$/.test(cell));
    const explanationAt = header.findIndex(cell => /解析/.test(cell));
    return rows.slice(1).flatMap((row, i) => {
      if (!row[stemAt]) return [];
      const choices = header.flatMap((cell, j) => {
        const letter = /^(?:选项\s*)?([A-H])(?:[.、]|选项)?$/i.exec(cell)?.[1];
        return letter && row[j] ? [letter.toUpperCase() + '. ' + row[j]] : [];
      });
      return [[(i + 1) + '. ' + row[stemAt], ...choices,
        row[answerAt] && '答案：' + row[answerAt],
        row[explanationAt] && '解析：' + row[explanationAt]].filter(Boolean).join('\n')];
    }).join('\n');
  }).join('\n');
}

export async function readQuestionFile(file) {
  const extension = file.name.split('.').pop().toLowerCase();
  if (['txt', 'md', 'csv'].includes(extension)) {
    const buffer = await file.arrayBuffer();
    let value;
    try {
      value = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      const bytes = new Uint8Array(buffer);
      const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le' : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : 'gb18030';
      value = new TextDecoder(encoding).decode(buffer);
    }
    if (extension !== 'csv') return value;
    const xlsx = await import('xlsx');
    return spreadsheetText([xlsx.utils.sheet_to_json(xlsx.read(value, { type: 'string', raw: true }).Sheets.Sheet1, { header: 1, defval: '' })]);
  }
  if (extension === 'docx') {
    const { default: mammoth } = await import('mammoth/mammoth.browser');
    return (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
  }
  if (extension === 'xlsx') {
    const xlsx = await import('xlsx');
    const book = xlsx.read(await file.arrayBuffer());
    return spreadsheetText(book.SheetNames.map(name => xlsx.utils.sheet_to_json(book.Sheets[name], { header: 1, defval: '', raw: false })));
  }
  throw new Error('请选择 TXT、MD、DOCX、XLSX 或 CSV 文件。');
}
