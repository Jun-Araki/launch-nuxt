export const parseAnsi = (text: string) => {
  const ansiColors: Record<string, string> = {
    "30": "color: #000",
    "31": "color: #e74c3c",
    "32": "color: #2ecc71",
    "33": "color: #f39c12",
    "34": "color: #3498db",
    "35": "color: #9b59b6",
    "36": "color: #1abc9c",
    "37": "color: #ecf0f1",
    "90": "color: #7f8c8d",
    "91": "color: #e74c3c",
    "92": "color: #2ecc71",
    "93": "color: #f1c40f",
    "94": "color: #3498db",
    "95": "color: #9b59b6",
    "96": "color: #1abc9c",
    "97": "color: #fff",
  };

  const parts: { text: string; style: string }[] = [];
  let currentStyle = "";
  let lastIndex = 0;
  const ansiRegex = /\x1b\[([0-9;]*)m/g;
  let match;

  while ((match = ansiRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({
        text: text.slice(lastIndex, match.index),
        style: currentStyle,
      });
    }
    const codes = match[1].split(";");
    for (const code of codes) {
      if (code === "0" || code === "") {
        currentStyle = "";
      } else if (code === "1") {
        currentStyle += "font-weight: bold;";
      } else if (ansiColors[code]) {
        currentStyle += ansiColors[code] + ";";
      }
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex), style: currentStyle });
  }

  return parts;
};
