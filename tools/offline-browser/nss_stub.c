/* Minimal ABI stubs so headless Chromium can load without system NSS.
   Only used in this offline sandbox for automated tests. */
#include <stddef.h>
long NSS_InitReadWrite(const char*p){return 0;}
long NSS_NoDB_Init(const char*p){return 0;}
int  NSS_VersionCheck(const char*v){return 1;}
void CERT_DestroyCertificate(void*c){}
void CERT_DestroyCertList(void*c){}
void* CERT_DupCertificate(void*c){return c;}
void* CERT_FindCertByDERCert(void*a,void*b){return 0;}
void* CERT_GetDefaultCertDB(void){return 0;}
long CERT_GetCertTrust(void*a,void*b){return 0;}
void* CERT_CreateSubjectCertList(void*a,void*b,void*c,void*d,int e){return 0;}
int CERT_IsUserCert(void*a){return 0;}
void* PK11_GetInternalKeySlot(void){return 0;}
void* PK11_FindCertInSlot(void*a,void*b,void*c){return 0;}
void* PK11_ReferenceSlot(void*a){return a;}
void PK11_FreeSlot(void*a){}
void PK11_SetPasswordFunc(void*f){}
const char* PK11_GetTokenName(void*a){return "stub";}
int PK11_IsPresent(void*a){return 0;}
int PK11_NeedUserInit(void*a){return 0;}
void* PK11_ListCerts(int a, void*b){return 0;}
long PK11_InitPin(void*a,const char*b,const char*c){return 0;}
void* PK11_GetModule(void*a){return 0;}
void* SECMOD_GetDefaultModuleList(void){return 0;}
void* SECMOD_GetDefaultModuleListLock(void){return 0;}
void SECMOD_GetReadLock(void*a){}
void SECMOD_ReleaseReadLock(void*a){}
void SECMOD_DestroyModule(void*a){}
void* SECMOD_LoadUserModule(void*a,void*b,void*c){return 0;}
void* PK11_FindGenericObjects(void*a,void*b){return 0;}
void* PK11_GetNextGenericObject(void*a){return 0;}
void PK11_DestroyGenericObjects(void*a){}
long PK11_ReadRawAttribute(void*a,int b,void*c){return -1;}
void* SECITEM_AllocItem(void*a,void*b,unsigned int c){return 0;}
int SECITEM_FreeItem(void*a,int b){return 0;}
int PK11_HasRootCerts(void){return 0;}
int PK11_HasAttributeSet(void*a,int b,int c){return 0;}
long NSS_SetAlgorithmPolicy(long a,unsigned long b,unsigned long c){return 0;}

int PR_Init(int a,int b,int c){return 0;}
int PR_GetError(void){return -1;}
int PR_GetErrorTextLength(void){return 0;}
void PR_GetErrorText(void*buf){buf?*(char*)buf=0:0;}
int PR_GetOSError(void){return 0;}
long long PR_Now(void){return 0;}
