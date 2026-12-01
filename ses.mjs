import {SESv2Client,SendEmailCommand} from '@aws-sdk/client-sesv2';

const EMAIL=/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
export function validRecoveryEmail(value){
 return typeof value==='string'&&value.length<=254&&EMAIL.test(value)&&!/[\r\n]/.test(value);
}
export function validateSesSettings(data){
 if(!data||typeof data!=='object')throw Error('Amazon SES settings required');
 const region=String(data.region||'').trim().toLowerCase();
 const accessKeyId=String(data.accessKeyId||'').trim();
 const secretAccessKey=String(data.secretAccessKey||'');
 const fromEmail=String(data.fromEmail||'').trim().toLowerCase();
 const fromName=String(data.fromName||'Scouts SA Jamboree').trim();
 if(!/^(?:us|eu|af|ap|sa|ca|me|il|mx|cn)-(?:[a-z]+-)+\d$/.test(region))throw Error('Enter a valid AWS SES Region (for example, eu-west-1 or af-south-1)');
 if(!/^[A-Z0-9]{16,128}$/.test(accessKeyId))throw Error('Enter an AWS IAM Access Key ID, not an SES SMTP username');
 if(secretAccessKey.length<20||secretAccessKey.length>128||/[\r\n]/.test(secretAccessKey))throw Error('Enter a valid AWS IAM Secret Access Key, not an SES SMTP password');
 if(!validRecoveryEmail(fromEmail)||fromName.length<2||fromName.length>100||/[\r\n]/.test(fromName))throw Error('Enter a valid sender name and verified email address');
 return {region,accessKeyId,secretAccessKey,fromEmail,fromName};
}
export function safeSesSettings(settings){
 if(!settings)return {configured:false,secretConfigured:false,accessKeyConfigured:false};
 return {
  configured:!!(settings.region&&settings.accessKeyId&&settings.secretAccessKey&&settings.fromEmail),
  region:settings.region,fromEmail:settings.fromEmail,fromName:settings.fromName,
  accessKeyConfigured:!!settings.accessKeyId,secretConfigured:!!settings.secretAccessKey,
  accessKeyHint:settings.accessKeyId?'••••'+settings.accessKeyId.slice(-4):''
 };
}
export async function sendSesEmail(settings,to,subject,text){
 if(!validRecoveryEmail(to))throw Error('Invalid recipient email address');
 if(typeof subject!=='string'||!subject||subject.length>200||/[\r\n]/.test(subject))throw Error('Invalid message subject');
 if(typeof text!=='string'||!text||text.length>20000)throw Error('Invalid message body');
 const client=new SESv2Client({
  region:settings.region,
  credentials:{accessKeyId:settings.accessKeyId,secretAccessKey:settings.secretAccessKey},
  maxAttempts:1,
  requestHandler:undefined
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
