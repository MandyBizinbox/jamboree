import {SESv2Client,SendEmailCommand} from '@aws-sdk/client-sesv2';

const EMAIL=/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
export function validRecoveryEmail(value){
 return typeof value==='string'&&value.length<=254&&EMAIL.test(value)&&!/[\r\n]/.test(value);
}
// Configuration comes exclusively from John’s private runtime environment, never the CMT database.
// AWS SES SMTP credentials are NOT accepted here; these are AWS API IAM credentials.
export function sesSettingsFromEnv(env=process.env){
 const data={
  region:String(env.SES_AWS_REGION||env.AWS_REGION||env.AWS_DEFAULT_REGION||'').trim().toLowerCase(),
  accessKeyId:String(env.SES_AWS_ACCESS_KEY||'').trim(),
  secretAccessKey:String(env.SES_AWS_SECRET_ACCESS_KEY||''),
  fromEmail:String(env.MAIL_FROM_ADDRESS||'').trim().toLowerCase(),
  fromName:String(env.MAIL_FROM_NAME||'').trim()
 };
 if(!/^(?:us|eu|af|ap|sa|ca|me|il|mx|cn)-(?:[a-z]+-)+\\d$/.test(data.region))return null;
 if(!/^[A-Z0-9]{16,128}$/.test(data.accessKeyId))return null;
 if(data.secretAccessKey.length<20||data.secretAccessKey.length>128||/[\\r\\n]/.test(data.secretAccessKey))return null;
 if(!validRecoveryEmail(data.fromEmail)||!data.fromName||data.fromName.length>100||/[\\r\\n]/.test(data.fromName))return null;
 return data;
}
export async function sendSesEmail(settings,to,subject,text){
 if(!validRecoveryEmail(to))throw Error('Invalid recipient email address');
 if(typeof subject!=='string'||!subject||subject.length>200||/[\r\n]/.test(subject))throw Error('Invalid message subject');
 if(typeof text!=='string'||!text||text.length>20000)throw Error('Invalid message body');
 const client=new SESv2Client({
  region:settings.region,
  credentials:{accessKeyId:settings.accessKeyId,secretAccessKey:settings.secretAccessKey},
  maxAttempts:1,
 });
 try{
  const output=await client.send(new SendEmailCommand({
   FromEmailAddress:`"${settings.fromName.replace(/["\\]/g,'')}" <${settings.fromEmail}>`,
   Destination:{ToAddresses:[to]},
   Content:{Simple:{Subject:{Data:subject,Charset:'UTF-8'},Body:{Text:{Data:text,Charset:'UTF-8'}}}}
  }));
  if(!output.MessageId)throw Error('Amazon SES did not acknowledge the message');
  return true;
 }finally{client.destroy();}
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
  'Keep this code private. Anyone with this code and your reference can access your draft.',
  'If you did not request this email, do not share the code. Contact the contingent team.',
  '',
  'This email contains no participant health or identity information.'
 ].join('\n');
}
