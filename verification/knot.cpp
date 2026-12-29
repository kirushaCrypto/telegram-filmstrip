#include <cmath>
#include <algorithm>
#include <cstdio>
using namespace std;
const int W=960,H=540;
unsigned char img[H][W][3];float dep[H][W];
int main(){
 for(int f=0;f<144;f++){
 double t=f*M_PI/72;
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){dep[y][x]=-1000; double e=exp(-pow((x-480)/380.,2)-pow((y-270)/270.,2));img[y][x][0]=10+26*e;img[y][x][1]=12+24*e;img[y][x][2]=35+60*e;}
 for(int s=0;s<1100;s++){
 double a=s*2*M_PI/1100, u=sin(a)+2*sin(2*a),v=cos(a)-2*cos(2*a),w=-sin(3*a), b=0.7*sin(t*2)+.45;
 double x=u*cos(t)-v*sin(t), yy=u*sin(t)+v*cos(t),y=yy*cos(b)-w*sin(b),z=w*cos(b)+yy*sin(b);
 double scale=76*(1+.08*z),cx=480+x*scale,cy=270+y*scale,r=scale*(.46+.13*cos(7*a+2*t));
 double col[3];for(int c=0;c<3;c++)col[c]=136+110*cos(a*2+t*2-c*2.094);
 for(int i=max(0,int(cy-r));i<min(H,int(cy+r)+1);i++)for(int j=max(0,int(cx-r));j<min(W,int(cx+r)+1);j++){
 double dx=(j-cx)/r,dy=(i-cy)/r, d=1-dx*dx-dy*dy;if(d<0)continue;
 double dz=sqrt(d),zz=z*76+dz*r;if(zz<dep[i][j])continue;dep[i][j]=zz;
 double light=.6+.48*(-dx*.35-dy*.7+dz*.62)+zz*.0013;
 double gloss=150*pow(max(0.,-dx*.25-dy*.45+dz*.856),32)+80*pow(1-dz,3)+66*pow(max(0.,dx*.75+dy*.6+dz*.28),12);
 for(int c=0;c<3;c++)img[i][j][c]=clamp(col[c]*light+gloss,0.,255.);
 }}
 fwrite(img,1,sizeof(img),stdout);
 }
}
