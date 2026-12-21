const PDF_FILE = /\.pdf$/i;
const WORD_FILE = /\.docx?$/i;

// .xls is routed here too, so the reader can tell the user to save it as .xlsx.
const XLSX_FILE = /\.xlsx?$/i;
const MARKDOWN_FILE = /\.(md|markdown)$/i;
const TEXT_FILE = /\.txt$/i;
const CSV_FILE = /\.csv$/i;
const SVG_FILE = /\.svg$/i;
const HTML_FILE = /\.html?$/i;
const CANVAS_DOCUMENT_FILE = /\.excalidraw$/i;
const IMAGE_FILE = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;

const OPEN_FILE_EXTENSIONS = [
  'pdf', 'doc', 'docx', 'xlsx', 'xls', 'md', 'markdown', 'txt', 'csv', 'svg',
  'html', 'htm', 'excalidraw', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif',
];

const OPENABLE_FILE = new RegExp(`\\.(${OPEN_FILE_EXTENSIONS.join('|')})$`, 'i');

const OPEN_FILE_TYPES = new Map([
  ['pdf', ['PDF', PDF_FILE]],
  ['markdown', ['Markdown', MARKDOWN_FILE]],
  ['photos', ['Photos', IMAGE_FILE]],
  ['excel', ['Excel', XLSX_FILE]],
  ['word', ['Word', WORD_FILE]],
]);

const isOpenableFile = (file) => OPENABLE_FILE.test(file);

const isContentFile = (file) => MARKDOWN_FILE.test(file) || TEXT_FILE.test(file) || CSV_FILE.test(file)
  || SVG_FILE.test(file) || HTML_FILE.test(file) || CANVAS_DOCUMENT_FILE.test(file) || IMAGE_FILE.test(file);

function openDialogFilters(type) {
  const format = OPEN_FILE_TYPES.get(type);

  return format
    ? [
      { name: format[0], extensions: OPEN_FILE_EXTENSIONS.filter((ext) => format[1].test(`.${ext}`)) },
      { name: 'All supported files', extensions: OPEN_FILE_EXTENSIONS },
    ]
    : [{ name: 'Documents and Photos', extensions: OPEN_FILE_EXTENSIONS }];
}

module.exports = {
  PDF_FILE,
  WORD_FILE,
  XLSX_FILE,
  MARKDOWN_FILE,
  TEXT_FILE,
  CSV_FILE,
  SVG_FILE,
  HTML_FILE,
  CANVAS_DOCUMENT_FILE,
  IMAGE_FILE,
  OPEN_FILE_TYPES,
  isOpenableFile,
  isContentFile,
  openDialogFilters,
};
