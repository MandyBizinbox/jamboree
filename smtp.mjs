import nodemailer from 'nodemailer';

const EMAIL=/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
export function validRecoveryEmail(value){
 return typeof value==='string'&&value.length<=254&&EMAIL.test(value)&&!/[\r\n]/.test(value);
}
export function validateSmtpSettings(input){
 if(!input||typeof input!=='object')throw Error('SMTP settings required');
 const host=String(input.host||'').trim().toLowerCase();
 const port=Number(input.port);
 const fromEmail=String(input.fromEmail||'').trim().toLowerCase();
 const fromName=String(input.fromName||'Scouts SA Jamboree').trim();
 const username=String(input.username||'').trim();
 const password=String(input.password||'');
 if(!/^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)
   ||host.endsWith('.local')||host.endsWith('.internal'))throw Error('Enter a public SMTP hostname, e.g. smtp.example.org');
 if(![465,587,2525].includes(port))throw Error('SMTP port must be 465, 587 or 2525');
 if(!validRecoveryEmail(fromEmail)||fromName.length<2||fromName.length>100||/[\r\n]/.test(fromName))throw Error('Valid sender name and email required');
 if(!username||username.length>250||/[\r\n]/.test(username))throw Error('SMTP username required');
 if(password.length>1024)throw Error('SMTP password too long');
 return {host,port,fromEmail,fromName,username,password};
}
function transporter(settings){
 return nodemailer.createTransport({
  host:settings.host,port:settings.port,secure:settings.port===465,
  requireTLS:settings.port!==465,auth:{user:settings.username,pass:settings.password},
  connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,
  tls:{minVersion:'TLSv1.2',rejectUnauthorized:true,servername:settings.host}
 });
}
export async function sendSmtpEmail(settings,to,subject,text){
 if(!validRecoveryEmail(to))throw Error('Invalid recipient email');
 const client=transporter(settings);
 try{
  const sent=await client.sendMail({
   from:{name:settings.fromName,address:settings.fromEmail},
   to,subject,text,disableFileAccess:true,disableUrlAccess:true
  });
  if(!Array.isArray(sent.accepted)||!sent.accepted.some(v=>v.toLowerCase()===to.toLowerCase()))
   throw Error('SMTP did not accept the destination');
  return true;
 }finally{client.close();}
}
export async function verifySmtp(settings){
 const client=transporter(settings);
 try{return await client.verify();}finally{client.close();}
}
export function recoveryMessage(reference,code,expires,baseUrl='https://wsj.theforgeza.co.za/register'){
 return [
  'Your Scouts South Africa World Scout Jamboree registration draft was created.',
  '',
  'Registration reference: '+reference,
  'Private recovery code: '+code,
  'Recovery code expires: '+expires,
  '',
  'Resume your draft at '+baseUrl,
  '',
  'Keep this code private. Whoever has this code and your reference can access your draft.',
  'If you did not request this email, do not share the code. Contact the contingent team.',
  '',
  'This email contains no participant health or identity information.'
 ].join('\n');
}
