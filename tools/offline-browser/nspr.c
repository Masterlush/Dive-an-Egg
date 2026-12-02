int PR_Init(int a,int b,int c){return 0;}
int PR_GetError(void){return -1;}
int PR_GetErrorTextLength(void){return 0;}
void PR_GetErrorText(void*buf){if(buf)*(char*)buf=0;}
int PR_GetOSError(void){return 0;}
long long PR_Now(void){return 0;}
