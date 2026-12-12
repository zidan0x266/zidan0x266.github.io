/**
 * @OnlyCurrentDoc
 *
 * Contact form notifier for zidan0x266.github.io
 * -----------------------------------------------
 * Emails every new response of this Google Form to you with all the answers,
 * and sets Reply-To to the sender's address, so pressing "Reply" in Gmail
 * answers them directly.
 *
 * Install (once):
 *   1. Open the form in Google Forms > ⋮ (top right) > Apps Script.
 *   2. Replace everything in Code.gs with this file and click Save.
 *   3. Choose "setup" in the function menu and click Run; approve the permissions.
 *   4. Optional: choose "testWithLatestResponse" and Run to get a sample email now.
 */

// Where to send notifications. Leave empty to use the Google account that runs setup().
const NOTIFY_TO = '';

// Sender name shown in your inbox.
const SENDER_NAME = 'zidan0x266.github.io';

/** Run once: (re)creates the trigger that calls onContactSubmit on every new response. */
function setup() {
  const form = FormApp.getActiveForm();
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'onContactSubmit'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('onContactSubmit').forForm(form).onFormSubmit().create();
  Logger.log('Notifications on. They will be sent to ' + recipient_());
}

/** Sends a notification for the most recent response, to check that everything works. */
function testWithLatestResponse() {
  const responses = FormApp.getActiveForm().getResponses();
  if (!responses.length) throw new Error('This form has no responses yet. Send one from the website first.');
  onContactSubmit({ response: responses[responses.length - 1] });
  Logger.log('Sample notification sent to ' + recipient_());
}

/** Trigger handler: one email per form response. */
function onContactSubmit(e) {
  const response = e.response;
  const rows = response.getItemResponses().map(function (r) {
    const value = r.getResponse();
    return { title: r.getItem().getTitle(), value: Array.isArray(value) ? value.join(', ') : String(value) };
  });

  const find = function (word) {
    const row = rows.filter(function (r) { return r.title.toLowerCase().indexOf(word) !== -1; })[0];
    return row ? row.value.trim() : '';
  };
  const name = find('name') || 'someone';
  const email = find('email');
  const reason = find('reason');
  const validEmail = /^[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+$/.test(email);

  const when = Utilities.formatDate(response.getTimestamp(), Session.getScriptTimeZone(), 'EEE d MMM yyyy, HH:mm z');
  const subject = 'Website contact' + (reason ? ': ' + reason : '') + ' from ' + name;

  const text = rows.map(function (r) { return r.title + ':\n' + (r.value || '(blank)'); }).join('\n\n') +
    '\n\nReceived ' + when + (validEmail ? '\nReply to this email to answer ' + name + ' directly.' : '');

  const html =
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1f2328;max-width:640px">' +
    '<p style="margin:0 0 14px">New message from your website contact form.</p>' +
    '<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%">' +
    rows.map(function (r) {
      return '<tr><td style="padding:8px 12px 8px 0;vertical-align:top;color:#5b636d;white-space:nowrap;border-top:1px solid #e5e1db">' +
        esc_(r.title) + '</td><td style="padding:8px 0;border-top:1px solid #e5e1db;white-space:pre-wrap">' +
        (r.value ? esc_(r.value) : '<i style="color:#8a929b">blank</i>') + '</td></tr>';
    }).join('') +
    '</table>' +
    '<p style="margin:16px 0 0;color:#8a929b;font-size:12px">Received ' + esc_(when) +
    (validEmail ? '. Reply to this email to answer ' + esc_(name) + ' directly.' : '. No valid email address was given.') +
    '</p></div>';

  const options = { name: SENDER_NAME, htmlBody: html };
  if (validEmail) options.replyTo = email;
  MailApp.sendEmail(recipient_(), subject, text, options);
}

function recipient_() {
  return NOTIFY_TO || Session.getEffectiveUser().getEmail();
}

function esc_(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
