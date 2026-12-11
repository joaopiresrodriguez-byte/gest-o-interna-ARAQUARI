/**
 * Google Apps Script - Webhook para Gestão Interna ARAQUARI
 * 
 * INSTRUÇÕES:
 * 1. Cole este código no Apps Script da planilha principal (Extensões → Apps Script)
 * 2. Salve e implante como Web App (Implantar → Nova implantação → App da Web)
 * 3. Garanta acesso para "Qualquer um" (Anyone) e execute como "Eu"
 * 4. IMPORTANTE: Compartilhe TODAS as planilhas como Editor com a sua conta Google
 * 5. Configure a URL gerada como secret APPS_SCRIPT_WEBHOOK_URL na Edge
 *    Function apps-script-proxy (NÃO no frontend/.env público).
 * 6. Em Propriedades do script, defina APPS_SCRIPT_SHARED_SECRET (mesmo valor
 *    do secret da Edge). Sem ele, TODAS as ações são recusadas (P0/F4-01).
 */

function jsonOut_(obj) {
    return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function handlePayload_(payload) {
    try {
        // P0/F4-01: segredo compartilhado obrigatório — só o proxy (Edge) conhece.
        var expectedSecret = PropertiesService.getScriptProperties().getProperty('APPS_SCRIPT_SHARED_SECRET');
        if (!expectedSecret) {
            return jsonOut_({ success: false, error: 'APPS_SCRIPT_SHARED_SECRET não configurado no Apps Script.' });
        }
        if (!payload.secret || payload.secret !== expectedSecret) {
            return jsonOut_({ success: false, error: 'unauthorized' });
        }
        var action = payload.action || 'sync';

        // 1. AÇÃO: CRIAR NOVA PLANILHA NO DRIVE
        if (action === 'createSpreadsheet') {
            var name = payload.name || 'Nova Planilha B3';
            var folderId = payload.folderId || '1g-Aby4GnKZUNRenTpPiXMhJj38LStWHO';
            
            var newSS = SpreadsheetApp.create(name);
            var file = DriveApp.getFileById(newSS.getId());
            
            var folder = DriveApp.getFolderById(folderId);
            folder.addFile(file);
            DriveApp.getRootFolder().removeFile(file);

            return ContentService
                .createTextOutput(JSON.stringify({ 
                    success: true, 
                    spreadsheetId: newSS.getId(),
                    url: newSS.getUrl()
                }))
                .setMimeType(ContentService.MimeType.JSON);
        }

        // 1.1 AÇÃO: ENVIAR E-MAIL (GRATUITO VIA GOOGLE APPS SCRIPT)
        if (action === 'sendEmail') {
            var recipient = payload.recipient || payload.to;
            var subject = payload.subject || 'Aviso de Escala - CBMSC Araquari';
            var body = payload.body || '';
            var htmlBody = payload.htmlBody;

            if (!recipient) {
                return ContentService
                    .createTextOutput(JSON.stringify({ success: false, error: 'Destinatário (recipient) não fornecido.' }))
                    .setMimeType(ContentService.MimeType.JSON);
            }

            var emailOptions = {
                name: 'CBMSC Araquari - Gestão de Escalas',
            };
            if (htmlBody) {
                emailOptions.htmlBody = htmlBody;
            }

            MailApp.sendEmail(recipient, subject, body, emailOptions);

            return ContentService
                .createTextOutput(JSON.stringify({ success: true, recipient: recipient }))
                .setMimeType(ContentService.MimeType.JSON);
        }

        // 2. AÇÃO: DELETAR LINHA NA PLANILHA
        if (action === 'delete') {
            var delSpreadsheetId = payload.spreadsheetId;
            var delSheetName = payload.sheet;
            var delKeyColumnIndex = payload.keyColumnIndex;
            var delKeyValue = payload.keyValue;

            var delSS;
            try {
                delSS = delSpreadsheetId
                    ? SpreadsheetApp.openById(delSpreadsheetId)
                    : SpreadsheetApp.getActiveSpreadsheet();
            } catch (e) {
                return ContentService
                    .createTextOutput(JSON.stringify({ success: false, error: 'Sem permissão para abrir planilha: ' + e.toString() }))
                    .setMimeType(ContentService.MimeType.JSON);
            }

            var delSheet = delSS.getSheetByName(delSheetName);
            if (!delSheet) {
                return ContentService
                    .createTextOutput(JSON.stringify({ success: false, error: 'Aba não encontrada: ' + delSheetName }))
                    .setMimeType(ContentService.MimeType.JSON);
            }

            var delLastRow = delSheet.getLastRow();
            var delRowIndex = -1;
            if (delLastRow > 1 && delKeyColumnIndex !== undefined && delKeyValue) {
                var delRange = delSheet.getRange(2, delKeyColumnIndex + 1, delLastRow - 1, 1);
                var delValues = delRange.getValues();
                for (var d = 0; d < delValues.length; d++) {
                    if (String(delValues[d][0]) === String(delKeyValue)) {
                        delRowIndex = d + 2;
                        break;
                    }
                }
            }

            if (delRowIndex > 0) {
                delSheet.deleteRow(delRowIndex);
                return ContentService
                    .createTextOutput(JSON.stringify({ success: true, sheet: delSheetName, row: delRowIndex, deleted: true }))
                    .setMimeType(ContentService.MimeType.JSON);
            } else {
                return ContentService
                    .createTextOutput(JSON.stringify({ success: true, sheet: delSheetName, deleted: false, message: 'Linha não encontrada na planilha (já removida ou chave inválida).' }))
                    .setMimeType(ContentService.MimeType.JSON);
            }
        }

        // 3. AÇÃO: SINCRONIZAR/ATUALIZAR DADOS (PADRÃO)
        var sheetName = payload.sheet;
        var data = payload.data;
        var spreadsheetId = payload.spreadsheetId;
        var keyColumnIndex = payload.keyColumnIndex; // Índice 0-based
        var keyValue = payload.keyValue;
        var headers = payload.headers;

        var ss;
        if (spreadsheetId) {
            try {
                ss = SpreadsheetApp.openById(spreadsheetId);
            } catch (openErr) {
                return ContentService
                    .createTextOutput(JSON.stringify({ 
                        success: false, 
                        error: 'Sem permissão para acessar a planilha ID: ' + spreadsheetId + '. Compartilhe como Editor com sua conta Google. Detalhe: ' + openErr.toString()
                    }))
                    .setMimeType(ContentService.MimeType.JSON);
            }
        } else {
            ss = SpreadsheetApp.getActiveSpreadsheet();
        }

        var sheet = ss.getSheetByName(sheetName);
        if (!sheet) {
            try {
                sheet = ss.insertSheet(sheetName);
                if (headers && headers.length > 0) {
                    sheet.appendRow(headers);
                }
            } catch (insertErr) {
                return ContentService
                    .createTextOutput(JSON.stringify({ 
                        success: false, 
                        error: 'Falha ao criar aba "' + sheetName + '". Verifique permissões de Editor. Detalhe: ' + insertErr.toString()
                    }))
                    .setMimeType(ContentService.MimeType.JSON);
            }
        }

        var updated = false;
        var rowIndex = -1;

        // Se chave única informada, procura linha correspondente para atualizar
        if (keyColumnIndex !== undefined && keyColumnIndex !== null && keyValue) {
            var lastRow = sheet.getLastRow();
            if (lastRow > 1) {
                var range = sheet.getRange(2, keyColumnIndex + 1, lastRow - 1, 1);
                var values = range.getValues();
                for (var i = 0; i < values.length; i++) {
                    if (String(values[i][0]) === String(keyValue)) {
                        rowIndex = i + 2; // +2 devido à linha de cabeçalho e index 1-based
                        break;
                    }
                }
            }
        }

        if (rowIndex > 0) {
            // Atualiza linha existente
            sheet.getRange(rowIndex, 1, 1, data.length).setValues([data]);
            updated = true;
        } else {
            // Adiciona nova linha
            sheet.appendRow(data);
            rowIndex = sheet.getLastRow();
        }

        return ContentService
            .createTextOutput(JSON.stringify({ 
                success: true, 
                sheet: sheetName, 
                row: rowIndex, 
                updated: updated 
            }))
            .setMimeType(ContentService.MimeType.JSON);

    } catch (err) {
        return ContentService
            .createTextOutput(JSON.stringify({ success: false, error: err.toString() }))
            .setMimeType(ContentService.MimeType.JSON);
    }
}

function doPost(e) {
    return handlePayload_(JSON.parse(e.postData.contents));
}

function doGet(e) {
    // O proxy usa GET ?payload=... porque o redirect 302 do Apps Script
    // preserva GET (POST viraria GET sem corpo).
    if (e && e.parameter && e.parameter.payload) {
        return handlePayload_(JSON.parse(e.parameter.payload));
    }
    return ContentService
        .createTextOutput(JSON.stringify({ status: "ok", message: "Webhook ARAQUARI Ativo" }))
        .setMimeType(ContentService.MimeType.JSON);
}
