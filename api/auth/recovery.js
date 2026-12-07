import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://bzjxwrcefctxzxhmxtcd.supabase.co';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const SITE_URL = 'https://www.despachantepastor.com.br';
const FROM = 'Despachante Pastor <no-reply@despachantepastor.com.br>';
const GENERIC_MESSAGE = 'Se existir uma conta com este e-mail, enviaremos um link para redefinir sua senha. Confira também a caixa de spam.';

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.end(JSON.stringify(body));
}
function digest(value) { return createHash('sha256').update(String(value)).digest('hex'); }
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
function getClientIp(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()
    || String(req.headers['x-real-ip'] || 'unknown');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return json(res, 405, { error: 'Método não permitido.' });
  }
  const origin = String(req.headers.origin || '');
  if (origin && !['https://www.despachantepastor.com.br','https://despachantepastor.com.br'].includes(origin)) {
    return json(res, 403, { error: 'Origem não autorizada.' });
  }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  const email = String(body?.email || '').trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json(res, 200, { message: GENERIC_MESSAGE });
  }
  if (!SUPABASE_SERVICE_ROLE_KEY || !RESEND_API_KEY) {
    console.error('Password recovery is missing server configuration.');
    return json(res, 200, { message: GENERIC_MESSAGE });
  }
  try {
    const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {auth:{persistSession:false,autoRefreshToken:false}});
    const {data:allowed,error:limitError} = await sb.rpc('consume_auth_recovery_limit', {
      p_email_hash:digest(email), p_ip_hash:digest(getClientIp(req)),
    });
    if (limitError) throw limitError;
    if (allowed !== true) return json(res, 200, {message:GENERIC_MESSAGE});

    const {data,error} = await sb.auth.admin.generateLink({type:'recovery',email});
    if (error || !data?.properties?.hashed_token) {
      if (error) console.info('Password recovery request was not eligible for token generation.');
      return json(res, 200, {message:GENERIC_MESSAGE});
    }
    const resetUrl = `${SITE_URL}/redefinir-senha?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=recovery`;
    const safeUrl = escapeHtml(resetUrl);
    const emailResponse = await fetch('https://api.resend.com/emails', {
      method:'POST',
      headers:{Authorization:`Bearer ${RESEND_API_KEY}`,'Content-Type':'application/json'},
      body:JSON.stringify({
        from:FROM,to:[email],subject:'Redefina sua senha | Despachante Pastor',
        html:`<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f4f6f9;font-family:Arial,sans-serif;color:#14233b"><div style="max-width:560px;margin:36px auto;padding:36px 28px;background:#fff;border-radius:14px"><p style="font-size:12px;letter-spacing:1.5px;color:#9a7b3f;font-weight:bold">DESPACHANTE PASTOR</p><h1 style="font-size:25px;margin:22px 0 12px">Redefinição de senha</h1><p style="font-size:15px;line-height:1.7;color:#536174">Recebemos uma solicitação para criar uma nova senha para sua conta. Clique no botão abaixo para continuar.</p><p style="margin:30px 0"><a href="${safeUrl}" style="display:inline-block;padding:14px 22px;background:#c5a15b;color:#071b3a;text-decoration:none;border-radius:7px;font-weight:bold">Criar nova senha</a></p><p style="font-size:13px;line-height:1.6;color:#687589">Este link é de uso único e expira conforme o prazo de recuperação configurado na autenticação.</p><p style="font-size:12px;line-height:1.6;color:#8a94a3">Se você não solicitou a redefinição, ignore este e-mail. Sua senha continuará a mesma.</p></div></body></html>`,
        text:`Recebemos uma solicitação para redefinir sua senha do Despachante Pastor. Acesse: ${resetUrl}\n\nSe você não solicitou, ignore este e-mail.`,
      }),
    });
    if (!emailResponse.ok) {
      const details = await emailResponse.text().catch(()=> '');
      console.error('Resend password recovery delivery failed:',emailResponse.status,details.slice(0,300));
    }
    return json(res,200,{message:GENERIC_MESSAGE});
  } catch(error) {
    console.error('Password recovery request failed:',error?.message||error);
    return json(res,200,{message:GENERIC_MESSAGE});
  }
}
