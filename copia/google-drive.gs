/**
 * Cópia de segurança da ótica no Google Drive.
 * Roda na conta Google do dono (script.google.com). Os arquivos chegam trancados com a COPIA_SENHA.
 *
 * 1. Rode "comecar": ele cria o token e agenda tudo.
 * 2. Copie o token que aparece no registro para o segredo COPIA_TOKEN, no Supabase.
 * 3. Rode "copiar" para fazer a primeira cópia.
 */
var ENDERECO = "https://stodlbyoyrianfciwfsf.supabase.co/functions/v1/copia";
var PASTA = "Cópia de segurança da ótica";
var FUSO = "America/Sao_Paulo";
var DIAS = 35;   // cópias diárias guardadas
var MESES = 12;  // depois disso, fica a primeira cópia de cada mês
var DIAS_FOTO_APAGADA = 90; // foto apagada no sistema sai da cópia depois deste prazo
var LIMITE_MS = 4.5 * 60 * 1000; // o Google encerra o script aos 6 minutos

function comecar() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty("TOKEN")) p.setProperty("TOKEN", (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ""));
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("copiar").timeBased().everyDays(1).atHour(3).inTimezone(FUSO).create();
  ScriptApp.newTrigger("resumoDaSemana").timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).inTimezone(FUSO).create();
  pasta_();
  console.log("COPIA_TOKEN: " + p.getProperty("TOKEN"));
}

function copiar() {
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(1000)) return;
  try {
    copiar_();
  } catch (e) {
    avisar_("A cópia de segurança da ótica falhou",
      "A cópia de " + dia_(new Date()) + " não foi feita.\n\nMotivo: " + e.message +
      "\n\nAs cópias anteriores continuam no Google Drive, na pasta \"" + PASTA + "\". O sistema tenta de novo amanhã.");
    throw e;
  } finally { trava.releaseLock(); }
}

function copiar_() {
  var inicio = Date.now(), p = PropertiesService.getScriptProperties();
  var raiz = pasta_(), dados = subpasta_(raiz, "dados"), fotos = subpasta_(raiz, "fotos");

  var r = pedir_({ parte: "dados" });
  var cabecalhos = r.getAllHeaders(), totais = {};
  Object.keys(cabecalhos).forEach(function (k) { if (k.toLowerCase() === "x-copia-totais") totais = JSON.parse(cabecalhos[k]); });
  guardar_(dados, "dados " + dia_(new Date()) + ".otica", r.getBlob());

  // Queda grande de um dia para o outro pode ser perda de dados: avisa e não apaga nenhuma cópia antiga.
  var antes = JSON.parse(p.getProperty("TOTAIS") || "{}");
  var caiu = ["os", "clientes", "oticas", "fotos"].filter(function (k) { return antes[k] >= 5 && totais[k] < antes[k] * 0.8; });
  if (caiu.length) {
    p.setProperty("SEM_LIMPEZA_ATE", String(Date.now() + 30 * 864e5));
    avisar_("Confira o sistema da ótica: há menos dados que ontem",
      caiu.map(function (k) { return nome_(k) + ": eram " + antes[k] + ", agora são " + totais[k]; }).join("\n") +
      "\n\nSe foi você que apagou, está tudo certo. Se não foi, os dados de antes estão na cópia. Nenhuma cópia antiga será apagada nos próximos 30 dias.");
  }
  p.setProperty("TOTAIS", JSON.stringify(totais));

  var faltam = copiarFotos_(fotos, inicio);
  if (Number(p.getProperty("SEM_LIMPEZA_ATE") || 0) < Date.now()) limpar_(dados);
  p.setProperty("ULTIMA", String(Date.now()));
  p.setProperty("FOTOS_FALTANDO", String(faltam));
  console.log("Cópia feita. " + frase_(totais) + (faltam ? " Fotos para a próxima vez: " + faltam + "." : ""));
}

/** Baixa só as fotos que ainda não estão no Drive. O que não couber no tempo fica para o dia seguinte. */
function copiarFotos_(destino, inicio) {
  var lista = JSON.parse(pedir_({ parte: "fotos" }).getContentText()), guardadas = {}, faltam = 0;
  for (var it = destino.getFiles(); it.hasNext();) { var a = it.next(); guardadas[a.getName()] = a; }
  lista.forEach(function (f) {
    var nome = f.caminho.replace(/\//g, "__") + ".otica", ja = guardadas[nome];
    delete guardadas[nome];
    if (ja) { if (ja.getDescription()) ja.setDescription(""); return; }
    if (Date.now() - inicio > LIMITE_MS) { faltam++; return; }
    guardar_(destino, nome, pedir_({ parte: "foto", caminho: f.caminho }).getBlob());
  });
  // Sobraram as que não existem mais no sistema.
  Object.keys(guardadas).forEach(function (nome) {
    var a = guardadas[nome], desde = Number(a.getDescription() || 0);
    if (!desde) a.setDescription(String(Date.now()));
    else if (Date.now() - desde > DIAS_FOTO_APAGADA * 864e5) a.setTrashed(true);
  });
  return faltam;
}

function limpar_(dados) {
  var hoje = Date.now(), copias = [], doMes = {};
  for (var it = dados.getFiles(); it.hasNext();) {
    var a = it.next(), m = /^dados (\d{4}-\d{2})-(\d{2})\.otica$/.exec(a.getName());
    if (m) copias.push({ arquivo: a, mes: m[1], data: m[1] + "-" + m[2] });
  }
  copias.sort(function (x, y) { return x.data < y.data ? -1 : 1; });
  copias.forEach(function (c) {
    var idade = (hoje - new Date(c.data + "T12:00:00Z").getTime()) / 864e5, primeira = !doMes[c.mes];
    doMes[c.mes] = true;
    if (idade > DIAS && !(primeira && idade <= MESES * 31)) c.arquivo.setTrashed(true);
  });
}

function resumoDaSemana() {
  var p = PropertiesService.getScriptProperties(), ultima = Number(p.getProperty("ULTIMA") || 0);
  var atrasada = Date.now() - ultima > 2 * 864e5, faltam = Number(p.getProperty("FOTOS_FALTANDO") || 0);
  avisar_(atrasada ? "Atenção: a cópia da ótica está parada" : "Cópia da ótica em dia",
    (ultima ? "Última cópia: " + Utilities.formatDate(new Date(ultima), FUSO, "dd/MM/yyyy 'às' HH:mm") + "." : "Nenhuma cópia foi feita ainda.") +
    "\n" + frase_(JSON.parse(p.getProperty("TOTAIS") || "{}")) +
    (faltam ? "\nFotos que ainda vão entrar na cópia: " + faltam + "." : "") + "\n\nPasta: " + pasta_().getUrl());
}

function pedir_(corpo) {
  var r;
  for (var i = 0; i < 3; i++) {
    if (i) Utilities.sleep(5000 * i);
    r = UrlFetchApp.fetch(ENDERECO, { method: "post", contentType: "application/json", payload: JSON.stringify(corpo),
      headers: { "x-copia-token": PropertiesService.getScriptProperties().getProperty("TOKEN") }, muteHttpExceptions: true });
    if (r.getResponseCode() === 200) return r;
    if (r.getResponseCode() < 500) break;
  }
  throw new Error("o sistema respondeu " + r.getResponseCode() + ": " + r.getContentText().slice(0, 200));
}

/** Só troca o arquivo do dia depois que o novo chegou inteiro. */
function guardar_(destino, nome, blob) {
  var bytes = blob.getBytes();
  if (bytes.length < 51 || Utilities.newBlob(bytes.slice(0, 6)).getDataAsString() !== "OTICA1") throw new Error("o arquivo " + nome + " chegou estragado");
  var velhos = [];
  for (var it = destino.getFilesByName(nome); it.hasNext();) velhos.push(it.next());
  var novo = destino.createFile(blob.setName(nome));
  if (novo.getSize() !== bytes.length) { novo.setTrashed(true); throw new Error("o Google Drive não guardou o arquivo " + nome + " inteiro"); }
  velhos.forEach(function (a) { a.setTrashed(true); });
}

function pasta_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty("PASTA_ID");
  if (id) { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; }
  var nova = DriveApp.createFolder(PASTA);
  p.setProperty("PASTA_ID", nova.getId());
  return nova;
}

function subpasta_(raiz, nome) {
  var it = raiz.getFoldersByName(nome);
  return it.hasNext() ? it.next() : raiz.createFolder(nome);
}

function nome_(k) { return { os: "OS", clientes: "Clientes", oticas: "Óticas", fotos: "Fotos" }[k]; }
function frase_(t) { return ["oticas", "os", "clientes", "fotos"].map(function (k) { return nome_(k) + ": " + (t[k] === undefined ? "?" : t[k]); }).join(", ") + "."; }
function dia_(d) { return Utilities.formatDate(d, FUSO, "yyyy-MM-dd"); }
function avisar_(assunto, texto) { MailApp.sendEmail(Session.getEffectiveUser().getEmail(), assunto, texto); }
