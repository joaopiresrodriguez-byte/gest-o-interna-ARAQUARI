/**
 * Google Apps Script — SIGORA (somente envio de e-mail)
 *
 * Onda P0-Sync (ver AUDITORIA.md): as ações de planilha (`sync`/`delete`/
 * `createSpreadsheet`) foram REMOVIDAS — o sistema não sincroniza mais com
 * Google Sheets/Calendar; a fonte única é o banco e o backup é o CSV mensal
 * exportado pelo sistema. Este script existe apenas para enviar o e-mail de
 * publicação de escala do BC, via Edge Function apps-script-proxy.
 * Relay central multi-organização: o endereço remetente é a conta que
 * implantou este script; o nome exibido vem do `senderName` opcional do
 * payload (nome da unidade que publicou), com fallback neutro acima.
 *
 * INSTRUÇÕES:
 * 1. Cole este código no projeto Apps Script → Salvar → Implantar como Web App
 *    (Nova implantação → App da Web; executar como "Eu"; acesso "Qualquer um").
 * 2. Configure a URL gerada como secret APPS_SCRIPT_WEBHOOK_URL na Edge
 *    apps-script-proxy (NÃO no frontend/.env público).
 * 3. Em Propriedades do script, defina APPS_SCRIPT_SHARED_SECRET (mesmo valor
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

        var action = payload.action || '';
        if (action !== 'sendEmail') {
            // Onda P0-Sync: sync/delete/createSpreadsheet removidos de propósito.
            return jsonOut_({ success: false, error: 'Ação não suportada. Este script aceita apenas sendEmail.' });
        }

        var recipient = payload.recipient || payload.to;
        var subject = payload.subject || 'Aviso de Escala';
        var body = payload.body || '';
        var htmlBody = payload.htmlBody;
        var senderNameBruto = typeof payload.senderName === 'string' ? payload.senderName : '';
        var senderName = senderNameBruto.replace(/[\r\n"]/g, '').trim().slice(0, 100);

        if (!recipient) {
            return ContentService
                .createTextOutput(JSON.stringify({ success: false, error: 'Destinatário (recipient) não fornecido.' }))
                .setMimeType(ContentService.MimeType.JSON);
        }

        var emailOptions = {
            name: senderName || 'SIGORA - Gestão de Escalas',
        };
        if (htmlBody) {
            emailOptions.htmlBody = htmlBody;
        }

        MailApp.sendEmail(recipient, subject, body, emailOptions);

        return ContentService
            .createTextOutput(JSON.stringify({ success: true, recipient: recipient }))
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
        .createTextOutput(JSON.stringify({ status: "ok", message: "Webhook ARAQUARI Ativo (somente e-mail)" }))
        .setMimeType(ContentService.MimeType.JSON);
}
