/*
 * Vending Summit 2027: PDF-Erzeugung im Browser (ohne Bibliothek).
 * VSPDF.proforma(order) -> Proforma-Rechnung, VSPDF.tickets(order) -> alle Tickets mit QR-Code.
 * QR-Codes über js/qrcode.js (qrcode-generator, MIT).
 */
(function (root) {
  'use strict';

  var SELLER = {
    name: 'SpätiMat GmbH',
    street: 'Dorfstraße 80/81',
    city: '19348 Perleberg',
    country: 'Deutschland',
    phone: '+49 152 27872000',
    mail: 'service@spaetimat.com',
    web: 'summit.spaetimat.com',
    register: 'Amtsgericht Neuruppin, HRB 13199',
    ceo: 'Till Rüdiger-Gottschalk',
    vatId: '' /* USt-IdNr. hier eintragen, dann erscheint sie im Fuß */
  };
  /* Original-Logo (schwarz), 459×108 px Graustufen, Flate + ASCII85 */
  var LOGO = { w: 459, h: 108, d: "GhVOj#C%!&p:jQ#V?8!8<uY$gW6^2hOb@h>5QVOL@%iB?'eE>'Jd(gc6h0t'cO+-V2ao$7\"9]DM&4$=3#S9<.8aan'B6O%+gmu'(pS,=hl1\\ce%*?2pZa97mF3a6E3A[FEJ#I2/J*@bLX\"/]\"_M/\\VmQ\\Ni?!$skTe)iJU)'L6C3<q`c&8b=#/C=Lnj@ciYl&j7RL[^)!?M4QHFZeork0'5oc-Sa,mP*mSQ&XFk2.#u_8p+%DDNr7FeTAh^KiQ7&2j[U6>7-e)LnI2\\L)eZ@J&sV1Y@4WM?70bb-F&[qfa5G?h[)RV?=j/Ju)?M'+Wl$;[;IB6mO8e`[^&B!G,Vr<!k/WoG6esPK^cBNpPiFedBEG-uYkG0HNe>)rA00%a;[KOs`J4M`G`)qDSN!Rumq5I($_?5VSW<2L=Vs3r\\_P##b?,K;)!]MDCkFKKT&-Wi?dM,@m'5*<0VV0^l3G>IWE,MifWAR/C^WPYHtCd0Z(<bUZL$[\"?ukZdX&)r[!^)F`P-V80A6oTk*s5d=u5D`3.EX`5-1(+I'1;Nm.J+6NXS4@m@R+*pc%#5ad<gZr+BuCi11a+L7*^W%M<?@Kq<:h>2Cm-((R(fHUTb6b0>3d-&/;h0)!f4BTk&kW[2?3m%<C']2]1>$6gi`LB]\\MP8I)%2.OG8M*dnkRaJ^hpi%q?\\PsaDI>2N3g=6`B.sN^gT'24e__]C\"To88MSHL#(]Oh-<mCOIL-UX\\OP!GuCN`&d;Ql<f[IMRA>G?X]6:fSVf(J)'*_>1K/;QG4Ku=f8<pRSqN&rR.6^=3g[&n4M!JI_K(Y(O5It:MfcSu%m.$Q.\"J</e7Y&\"WT:nDc<IV[kmR,#6]VTr)2?1F*T1Ep\"*dF5s&4b6`IP[Gn><eLHJ36^_[n*u_M*PS#rLa3?[iV@Q9`@U\"XqmZp'@CaeMH('0!=`mI3l,q/kWp8&5<RoXM2%FO:_2F%SiVR?*Mg#m.^@Lj?SZhD6^!GUArr)KjT.?:F/%/<X#*_X&^`>ihrfCtk2;9Qd>]!R0[\"=g<S?/f^SG[hi!t#BnL5c*T9IgTJbj4(H,9sZnIc#TCr:9ghf6ffi0L%WT,:>E3-S7,94YnlU-R1]+.jI2?4#\\fW0=S/m6%<53Eq9[Qd'U9?o(ln[ouelP=4f/f]5Yj$ST9)1Sq>bi*o0cCHDfn9BBNf;AbWb(1oh\\<C[RIVRW:d)T\"S%MdX%e_]HK-Y2*EN91F')A_2*kQrSklGlAuKg40Cd9S@1#<2fIQQ9rlj>S@;/_%D4.!0TS/q:O\\r&bfi6Q*sp2->M;0:IplNahAN:qr5+t_]]VVoqbo^AHNdK7,+$G'iX^(soK?45Fe?5X,'t_XX9#/`Jiu*PLi#\"c2+8fT]4sR,\"Ja\\&Z#]gMa5L\"K&QoL=1G2VEr>8u-)md,k?PntNm9iT+nhc#`kK;U?K`opKDPXPLZo)hkH31PQK)eJVe`FW\"RT8mVP6p\\lkV)l)W:AST\"_2@o5g,^=Y<>U^cVqDG&m=gPk6-V5E*JEV^^EL%H[Hi7[AdM\"?k6h!_-Y/r:P5F_b3\\cak7iF-Zh76MV81U3B)VK2a*,,SQ.gc65L`(%*p]'\"IGk::5^SDkVGkI_RVeB42k8#$M>^<K.L*LacWM9=Ys##`)Vg>;_p\\;b;0UNs&\"2$<h.;T=S78a8J68ITV,)9M_:+5`pa>eL1001H;I/Pj-&sl$C^L3QiR-9'HZe5FOAYPEin\\,QV=k%XlG_qWZ>TsuD^ff1<+_CRUn5X7J;)]('_3$Lbq\\PE7T5-W^nfl<rCq5VceriqnEln2WtT%m^#N3J,e!f9Tf&!4&o/`=<PdgAEFXgB%:4RtDcAec\\HY(I8q5d%Qn-h-@uCmnkV-nXAr4!sRhbe1/X1'!KH?%R618E@2S:6W$b]7,V-ke]$__.>Ec\\-ZEt4J=!Qo91\"t`.SPU+l$C:_7&`X@=hge@f#ftHt7oB]H\">)/IpV#8CsSu,+\"'6OUJZG.3eBH_n8`]M>>]$?o@!\"Z)Bd[gJE_)<e?8uNXFea'(!5r0\\LAr>d+9;OO9)Lrl4Ci?at0#_kG9k.usE0_:Or!Po:CKd;g<0H22Q;RB6PhU6q[f\\(1!=)l+^VS+m$JBij\"Hq&8@@\\Lo@[(C4Sc#)gjn/X\"J%-=a0W]f2SMI\"hmPSss@tEDVP&u(3ctC,'Z0sI6GJ>6!DGe&R3'^X':hgk7>O8Td4[nEZ[l^Fc4\"T(eK^3(Wa\\X;U$<1qVn;EST8SI<Nr8G>>-fTaJdq8N@NKrcQm<uE>H>po^i3%Q!;P4%=eI@ARFlXHCIc<V'e`Dh\"1&rU(*6M\"<T]X+J)s<SlQ$q[mQ9.@Rq@^?ba4Xb,.m[3:kS)gU+!?TFK-?bZBf?]p&P\\_]$^q5IOf>oIL22GpB)j70Dl.hZ+$eC0<\\EN4fcGol5!Ze2/.>RBb-#>0*,(<UC^FkS]=hJ?2h^l,!7sGQ5hVbRRXBKMm<)YjC$Ha(PY7R?>SSh0VtO+Kf8YstMR;JU=l&<PV/[Tq;n5j?RuRKED_4OW=!0RQ]*=BcpV'%?\\ir+'qiSgC0\"!q^4OUl@_U4rm`ok+G6gb$?YOFh*^X>S=lP8=\\;^ui#^raVtK&Gr;cID=^7R;r\\:3JTqVDI_:&Db-FbDlinDt0m<JjkfZb%$kuN6#Dj/d[u^C0q[..Tf`\"m?pKkn!)s)oiBs'f6'+JeBYC5*I)#[><aRkb3h_P9ZE4(\"5mJ/hH\")r570rO)'\\:$4PUfWC5p]*G5?D/'^JTLe]jE&3WiYo&TV<BjWunXUg:s/X4qc$#pO@?7r-g!?<bPPj%<G37=hNcmc@>l*BXu\\3>q07?9s!1l?[I[mt1.fIJ]K4'R8s,Ub9JH`E2?1(gqEW*egio6CDXCQ\"uolGJjpFBc4iV)]o$BpI)7^4]b-hV1Jm<@@Lm\\3Z_2najrlRD`5d8mS=7rPjdjT[mOmHJ.;bCIqm^)$F&oCggZWM7FqWUb`]448e=%FJMl'moEB^J3(#qk60^:I'o2?H@]uTTGt7e94foJl,Ee1hJ(%+-8eIGHWo'ON]ia\\WbB;5I#MS3KDK2r_%_%^b2CW!K):SYYA+Yg`g$$o;RgQ%ELFUW2]MPoK,NQD@?Euph%8TXQAbC8X?`3B[WBs\"H`a;?&QiFskkicD&K3nn.X78Op_I2i5[?\\T)ReNP4H4$&?Ts^&AI\"'co/(fcAKBJ._pl3XY6+0\\#!!5bN)hpmoCu.\\Z:MJO^UEq.JYr&Oi@YHCu?NCBHK,PUn;`4nIg@F;OX'91&q5n&/XL&QD&1n@-ZEg#hoPj^llU@:*EX5/1gh><#<n`24=0>iDDXFG]CY,XoZYJUEeSEd=>IT(!`XNm$h0`>RmT+kOR=JgY[0\\.D=XPTHC'KnH$Z0c\"5&0^QpPch5A9%'Z6RUs*9D*4';]h=D8.g=4'i*=#d&DJnP\\Eo3L[ntS)GgYcZPgBERIaU@*>gHc\"Rm59:^2`Hgh;pWB%/]*gWF-i16gr?I\\iA^p8Rpu1%2Gm6H*t#Q5t`nXV]ckaL^:ZA&P?n/.*0@$\"aI1Kh`HS5=R(s7MSCBk_E&NN&$6(^/SK/T&-Brem#J(82QDi#B]JjDC_h6a*S--r%d>D@:@UY7_<\"Oen\\)CJ#s>t4G.s`#1$(#Fa=H![08nYq$:Y0&CDU09^A%A!8?X)#maQ@!+0D-HbA3H5':c`k+B:+lFN9.J0:R>36g!>keL@IED?L8WMWW5:]g0Z#fAe@G/!B&*;gKYX;Gj)H.5=:Y9ZHNFot&$+<!3gpc5AJ;90TJNDGud!i'W/p[fX>AI%3$2R:.t)_g6TC.P2K+o\\N=%Y*89;L=1D=8\\#IH$(,b\"Mo3I]bBaH:FPHdSjVc`2oFn$6^j=E![*k,P4nb.h^S>AT=R8'M]nU*'86^L_>qK1R2LBP2RS]I5^N7\\[2Ta:hL-k)PTpKRk3a#nrhb,t^F8%Jf%1p5Y3;Y3kGTKD_$<Bk1A/J6Jd#c9Qp]O]9W4'hkk2Y:/(e,+nRYb8TNlhAIb-_/.nWjE./A2B=!]@uX]`@2G6]Oe(i5oQAK$?0p$$Cs$C5e\\n(t(;07E+=E<H:6U(*?f9WtjIeauj-U&Fq1TEh,cR3,%1Ttg*^d<FD$B(VJ&miF9.m.bQ2N#autr7H!&-VQ4Mr\\+u)CVf8#@anOYYsn,Ak>:l6>Tr[2e;`!AjYl+&,m>fl'Xk;W(f-NW]:_?k8N%@I13HrgeQtaol(0S:+72@CCEUT\\EO1k+4l]@^dXI7cjN6Bh%&rkK?ZB;lTg\\Mn]@^M['^*JU[8'bF7sQ<%gH3cb4d+e`-e3j^&Fh,:MtH:hH\\#,>;VZU8j0eqsl^,b=((u6'oR=??^5\\<crWP0n7q;oB[^$PV2mktansZIL;Mk\"4DkRl2D0u2AV7^drTm__&[l+Kt]7hH_=jn/CG7fPEn$<WkPepH.-o(\\9#\"nT!*45>l^lJU:\\m-T.d(?.j8q\\FFg**cOO@gg(/-4`HRCZ+a$P]s<c'\"FqR3;/I45*;A-#RtEpF*>U6_>7,1i/(Ib^*\"\\QPE-.Tk)Sn!Zn!qk=:q#85=W1I?p0(qjiin%$XEXPbtQYA[RGM_VG:'SY9F?=itGS/8l!)PtLF)l2>Q7J!pp!P%/[rMTS2'AiG_qS.:B!Q+)I\"&o\\q<X7&P0qgsF9p9`Z]ksQE3e!J64/$uctOrWj$[&5\\e4-)`irPDm)\"*`ORNjJ!tqQ/A2.n8>QFNC,LU&frOr<<rH]k-ucTf3LsD;\\,I%3%%J+U78*iJAFIf.mW)9huZVI-Tt0YGB-WiM<#<>=ir@bI\\ci[t@S,<K?jI=8a1W8?*b8<uWpN&K-gX[ZTt9'#TAsJ)4g+HYT`/S-RVM0@Ls[9$N\\;10O?=blg$`0,3b;_F*S(=&cp^6eS)G7Fi8$r^j1qLn;220en.ik!f;3qC,Vs=.<$@4J\"VZ-LILW-C\"bF3Cc$BI8Bm(oXhR]=?m`spp4;3Q-,<R8h(8*@!5D%4:.l!\"gr,M7$Cj]IB6d>JcM.)qfUYdX@p*'L-k]D89WfS)+qEPjrk%'I:hOi[lbhqp,@fXh?YMcM)EZOQ._5;jqL+[H_W]>$g#u8;MgV8;TWWKj\"a86=D`gloS&B!0-SK-p/@^V'HN2i!rI?0KuCI7%a%TB!L&>4SF++\"6\\:bZj=C?UJ5uk)g2Ls9Pf5DBpkP<[Z;c^s?\"[^6eHQ!/71(-qri4Q*$7/ekp>_-mKNPeB(<V>k1\"bV8KC+^^\\CE$T9D^kP<qt1:it:a\\GO=uPG@F/1OWf+cj?O7C)cVC\"1SRGn6l,)oIs]79)0GbkUJ0gW-V_%7UI1[o,W,^gh),_d_r;c,%IFH.KSOr*qPi0Xe9]4DZQ!e&S@\"ubCr)M-#\\>f5H0eqa@%10K6b/c9[G7sEk>+P8gInC37[a$.re9sJ%3b@$@:O8&iXW\"Q\"AVk*7).t]Y=/g\"1>iHGV<s\"(`]!#.^,.9N7dlOT:XukY<-j%pH!E+_6n$^2V4_);Hfp'4.nt'E^.dj2KbAlOp>aEEd755=,*d2SUH_/.70%%(B()\"6YFoh,(bEJF]+-hK8!8ukm6@.kqG16?P5`:SL0VPaA1R1:\"%k(r\"]<7(rNJro)Wak2c+\"F<4#s'qQ*udp>g(U]UG<e&8EI8m8XAGL2>*Wc/93r7G2?t1rPYbhdD@;Ug?6<'64)^dO)`:Lgf?<IYc8jK$!Xs[E(5r[\\l0YtY\"[S2qpbQR,Ud*fDG0VC)^;Gq&L')DY+8qATk'FZ?\"T?^_dV)$j@P+<.)1XjejeR;VEQEWSdla_X0He\"1B'@XY!8'O4EcQ/!-;d`!ju9!YGj;A(.HToJX>6Lqp,OGRXkp#]cI:(W,-n60m!)GJ:6pfqRD,/iDQ'dr(8=be[\\`1!5bB*L<BmeA;I%mOi,\\T-0BiRiJ\\2Ok+7+e,0!Y0KX\\Db!KC)d%74d22755?DCM.qJ22)M\\\"fs!EWKmKh)@;UH,G>0I7G4>%EpOi[I6gY`A\\8H13DI$-J#tapFb3L?@n]qZqT&nqC@pk/MDYT`*><Ces:rdCR9tdB4O$#4nV2_BVptmZE@;M#)eO\"P+uI5RoHH$>A4Vi>.@u.7l+e,o'+1:J,JQ/T7$G5J):3Mp=t@CO.&8\"7<Cdo!IsIZ,]*/h^#';lM>!n:b97Q6omQ$j\"4GK8Zjr7O)#p_8<EtBu21d>\\Fdj)h,6\\_#A1,]eU'S6\\6Fdq!qr\\)!Cd63Q>Fo#r00t.;3q8s!(7*Q=8QH-%M`kLAe7L+l9:+:4dMY<\\:R+ng21It2X4eA2#\"B5Q!Mrhf&QUH:=ff/7<j8>MC7`\\R-aQS'VNRoWA-OOum\"JIH,]OerF]2D#NVYBlCI=oVoRaJ$:(NFr9D217_@@mr2tdLELg[P.N9g,H:QX(9gej9OU@fKu4k_^8;(@'2+NJVtU]sZD5tMujP\\0#c2;A8V_(q7#ijgEh&!pNN@WZY1*@)0jC?n$jjMmPu,Tp_Ll9fa%7nTB&U\"$GFl@g*PK(`k&,Ynan9W@[]m^s:HqT')-%_%/_1T.].M.Tk_(\\5qMASZog-U`]'j%tmj7MZ\"KmlO,f)ae\"XrdmY_8O$6(+e<ZG=R!)#a,ZLOSN'JqZFp)<s5udQ=kU'TV-G)Ooh)YJ?dJCK?U%4C.Y@B8$5Qo/B$Ana&!!,5rfILG27H/%6Zep\"WH*fF?6#C=Mdn^1DfSpHTH`gAgUT!`PQ7mi:g1hP-I^+]:JI&c!oA:@3?t4n,>%$La>=$bL.><kXD(l*bRag:[W6j[i<JdWkEVR8>@KZBCSM*9jDDQk^`A5&8ns`XPapO-ET<ojRl5!7Uf!o,N>a`i`'53VfLT^a8*:`>HkCuNUHls)%cqguDMk]D'8E;sq)^f@UhMt;FYE.#]=jEhN5TP^gJF.Um0mPQGHh[4`$bY\\%55kqo_:QeX^XVP'C_$e=0R].!cqsAlV#0bO]>GK*hR(=E`'3rV]LXAr70[7ZRC$\"=Gm4D@j14H8Y4Fu++]LTERYGVh(3,57qERg</nrD0p;hZX83(*NP[Zqjj=.gQ;*O=Z9=!6,&+J8AqSKe?&arpE'fu0-b(sS!@!%TAbStM!f:%36M\\0eXn9q@%_s.@[!\\E%Q\\ZIrG<6(6b+Xd3]MIF,L/M<ZKOZ,YG!?@k,=S&lmNF_2]1\"J&8qt*T+cbiIN6tbXAS7=\"%T'0?\\%^9@-Fk`t&qf$(?_l5fBft?*n_t:CgticJ^ngZIJgHFRqQgG73.l'S^&cqRq1C;b#NH(35Hfg(9&C*:OsS1*9QPk\"KUmH*,J+n)\\'%UF\"bJW!S3/kgN^J*fR6dgZdW\\_l+-hYc%co\"fS8$GQMT_nX]fes=hg>PjULqm#p9rDK(7]%@lW><bZpf7s/X5!)7AOXSN'$f<(b\")#1!Wmq[`<6Z]-tO]>TVCIYn=9n9s%\\MFs1mJ7f3TOdXktA)1<\\Z=@IlK3a)atMVT+oSI*gF3B0a*dm%dm4qlJ>N'4Ld\\j&oIj\\k)T>/![&8NbUXOtIF,FT,n9?f@Y/C[7K'8\"Qpme3aitPh]<r+_;6RVq9M,43;rY.cWtUmS'9AoG'1.Ge@=\":Bq3KQiNAPiXuC\\P`,X>VChDNS!*gP^cUBgap!g[9)'4aj`\"k.=nrCd.\"+/kV8W!Vn\\<!/7D`AP>gnVc<SFfq-]D.W;`L#kapt/pK(C)O'Cb6G1%fnubC>?BUM>Pfm)6oI7+&D?a\\Hr.G(FPdgOQTl3=K0pc9YCUhJnS'*rC]hQca@&6Q2LtAY%%'V/dNoI]3`k.lFI*6=etO5[Lg5=2^$f4K(>OGKRA\">B!l3W1@-c7,Y4@`)$Njl4(L\"B;9#A/,W!ag/D4*gr?\"\\]HR[95Xa&uTn%J$#Y,01ZWGf.Y?g>tHNrdCjWH%;XXo`l1U<8Og9X\"MiJuP`iHGQrM!W/&8h.6:5ViLdOf1Kd4_(c:::jU`Xh%t']foK8@$/KX!_-P-+5N]8[;h!YU3+t&U-0HJhroL-VPA-#@!\"LL'uj[7:s#[Vi-1dWXnGRX-Re$\"D']N$oJS_7)Bo`W.I5<4V0J,q4TlAnE`aaCN[XcNOS!C%09p0<H]Wra\"+$6/[bia8TnArlb8KZ3OUN#ah46d*-<SQi`p(#smD;28H8N&J:78Lm_+Ruog*#fH:T2Y:H1bHr!2-fn)3i4g?uP*7[S>j:m@,OKraED&j?e>UI@d[._un+s/pe@/,ba&9gNZ/PD7asi''\\ERWu8NLZ#!2DUUjU/>7lX-.=GUKL_J5K&SFY'pA(N$)Ms]dJCmo^4D]!;;=$>Z,P\"2!5#<bp]_jmt^?s?NLhNuWI&Q+)EV?1fYic#l>NqAf@88tlJ]L4(j[6=cgP<[\":QD.d6)m>\\pY3jDgf>bXE-cc.jGZ1BCYa)+s#p37eK.>YTSNr7iQ?7]P\\#1t*-[&-n2Df$4rGU6]puR.M:ZaI)F?h_<+:pg<(O\"eliCR5ct:iG-)C*ZC2I)>>%t/))D$(4%>L$[LPfT'\\\\?P-@Ma!SGlBgR\\\"nU(o<.:K&^4;\\X)W4GR2$B#g/dNRPK\\71QgJQQS3$H)`$/,0PrXHiE.a3XEKNldot9qhm(D\\lhANkLRHaW>G%u=fLN\"=c^Ek8&msr9FN9kuqqP9ruA7kJtEIG%G^6pqP9[D&RSW]G5h_2<;C;8cEKb%tQK#4V5]RK[i;g[^\"alm_3B(8C^k!8t2e$DPFDL2%p]eZoMd^+7tkDq0&)LLrH@K#e=$iBZm9?ZU%OO6-AYHT,o4enZp:k&D:d8.HgnCsSY6F/&H<OWL`k`q<phkt\\eXSd[?XMQpkLCa,..*0`Vb0EQ$aQZcfQT9$\"FP!d1MfSW/Uh'5A9^.h.PLDUicb%c;<Y*ItecH^T8d!P@X!_dB%fgl#0>Da.DJEACcis-gLne>AV`csge=0]DS,=mnO71/(1Sn6B0+pU)1\\-.`VQc3Nd-5Lhi:55rUHqtNR@Oi<L>8oAm8`FRQb7I?V(O@T*hksfYZ]#a5H*64hLqWQ*o1buSNlti0+J+b'<#/WO@hG[qdW#5*49'F`+b:L($rXO_M?OfFo2'-Q,8-\\J1pJi5gHen^gN(^#LtnJT5h?*:n@;fXq72(KCXLqe4#CHV18:OV`hP,NW%Zt?p)b+Bm-tNFlg@HV&A[*DJoT.jt#+-$q]b7B\"*2t\\dQ?b@]:o^\"2@kAjo6+=q2Pm7D_$aa%O%a1Is9PKb(Ec=&@0AJ#k=Q(lCe(46Ksll'7fXC/@#QDU\\`U8HfV<*X1/(MUbZ>Gf+EFdO>tBgX?,),5DF3]Pc#DGZag\">gAPCu**WUZ(==c8!D:)bXuX'LU917!QcbrnPig\"lG%k$13*Kil:;>'4F4VAKHl(a]\\Eo/)GG(YgWY`3JVLtW#o#FNb;s1]G#RW8]c-\"Xqlc]JNm_7+srOXX\\0Nc5rHnjt5QaZ:H+l+eiJ*sifY:4dCDa^/lbnH.&qNPR#+a3)&8ImuXbYa]G=&\"/-Ta<AQg3n,9kslhFijnM`.QI@ePY(UF=_$()nnD#L:O[8N>MHX\"nD][&VUpKj.[p@\\PXcdEp8&RsIWF`'WD>_Vbd?Uf:OV5jkB?i5-l:SaKQ,Ti%F\"225mjKk.lR[qXo_/<N&uW'$O/,ee&0k]WmB/,#b\"D1!K%o'4T[236pp#mem&#U43NPd6>*jafMem,,nJ[Vj1@`'#gbji:OeGr`mSIm-ZZGTh*aAf%!HE83e`C.*d57k?&-Cu#_Ap41t2B80DlWVOTte%/GA\"f($i\"!`Y)dECHE9<kEe/[+:1!K2,Z`+^`ng<e@f]ZdF9,a,^>HSqOtbrOn,r=ip%^K#C/[\\C/a#fip!UB^+D6h,>f[QTmV`!NMq&S)jJqfJ<bd4@A$k`Y`q5Js83O,/k'Y6,6ck'[QM**b3^pVr8'sMM;tb:nsgqhlFdN_:2r5l'2ns(.pV0k1Q#]!ZJ$Lf'R1aGb6?%(Tmk/,q=:7Vp/;?IB2VXco'A=.U]dXbcXNlH7'H_V(2e;2I!8#L2-B-kRI>P*6^C+1@7't^:I?!\\SX40hQ%]Jlc,r5Zc0a2](jW=m7V&OZ6A&S?Ia'RXIJ3c]\"9-]\"^B/=oS)^YJ7Z.s5-:8*TCG&FiUJKN01?>eVcFu\\B-NLZK$PNItVMT!ll%$Ru<u?!ifG2Q#?EPj>_Emu5f$+1QqqjLcLQ^nO(s4.J+TdQX1=1rEL<!gQgR(eeSG!rL)=1:^;Y_t3I8RoLqFO)hb'.=*]g?h'4-WtQgK:-HO\"M-M\\3Ytqo]%m4hqW)j4-$XPkiM,\"ee]IB/B!5OjhsL;ck/hqN!lCgg!8U:U;=f-&%h3K>ta;7;OEe,FQBA4hu@\\q[$u@GHCC.L;4cDEs4Gr3RtuMh]h<dT1l228^MoF[4/h)Mc^:D7<\\p&J$52B6'N0UIC2QnQDsNnP^#T7V<QH#EUrAD2dt)GWQq%4@^+MrM_a$H\\#=d#FY'@C)>6X#$/$BS<477&i[n&/%]+9d(MQ_He[TA=l9';-pF1Xc)cRE5-'44tI_ei-%K>fbDcdtP@%-KPK;j\\V*F@bL&(Ge/7CY!@Y^9>teD5djBUd^P;.O0OCCnLla!93F3[@<0tClD%L6=\"CRHc\\,3gt^FXD0DR027BmqGaM]rGBJ\\h?cGo;A]aL-I/p4W&3;ECn^!0diD;EqYsMVM&qEkr\\?0XtA(esXKTL5[L2_1Um4Wk_RufC49dIV0`QQ;Ob@&9=f.$`U:32!W8n+4tm!YuoG=LK?>(9?07MdJN#nKc\"1S=k^@HKmt,>YRSTppWK$_h)@7=rkQ_XScqIic`c*('k+VJ#]Ai+D*!nfN@)\\lXYb$]iLbnbP/B5\\pW>e#[udqqh-3P(ol(E>$qOpqR%*s1#)K0$HTIKu?j$pe!/>,i4\"n)1+u[%\"&:H][C%$>PSWb=!`h<(7k_*gNeF82[CL?cC#1\\in\"*8$4#?pC/?C($h`I1;?)PNqTn6Fk:TYQffH`NRXNr'?K]3TC-20\\7/t*2qU0).j6tjarg)f#p9Y)P*pabM`OXBf/!1'^4+:+8`1X7k2HOIj@kbA_]m_53i,H+t^V)$\\XFKG#MD9rpB,iMoV(e.pg8Yoc(b<)+10CB=34b>9`(i<ibPs\\hN[`44g(59jc(2j$*(ijFZK[<e^N-bEPT!bU\"U'D*m\"@<Via6lB.k?KEfeh?T?r%.7$f.Hi]<9M=IFBX3/Mofd&M\"M&3ah<Oh+0fq_I31L3(n+/HsJ;cqYUC8OG\\t+,D293>\"cg:h*V=sE@=->Oba]&=8Z/\\$at)IA&_gH+oh*TmUMP76'`0-]GKmXDl.bS\"Aj-\"XQ74I<aLRo0XnGVd;.PVh^=<UIWB^QCSt((VHo`)Y0XeJW5mX!AK!51K/qap+UCTan8/n%RCanMp8%2AlQ=Qp'63\\9r_^o?DUF7qQ\"_h(\\\\?n%mFP1n8H0G3550kYHh,^ZLXMWg\"`0h_<hPUtI!Ka1@T$[Q\"po9hob/:qDl>>Z;n\"/c;$75l;cc8Fp<J,!<7ePfp!rEUS^7ns,:8`E(bYNfJKMBO=9-#NWTrVl>cB3pH^XRG2\\1^VM55?5n49.?<,sBqlp9M@EO$q^Y%2@'Qf!Q[S`!<oHmH>4]o*.h77T`P`Wu`@^HN#6eo?+LbjYOpnc3NOgfI[*jN-:)LO]?sf0`&g*'0n-Hg8'S/TZWO@f>S7RslnEAq#-*8iL'J\\5nCPh<pbk+XD/d0.<4D&W,/kC0,$N5c$gWdiQM2T>]D*%Za'OG;/]:J@JFdfLe%j#_0]':&@E+O%B7uHOT(AZp?/@ZFLc:pLqm\\>]t+s^g1dp$i-Xk/4cVt;H`\"W4bXS#oh0q$*<UC`h<ZFp\\j>RbcB1J64T_4[\\qLL3Y>pQTlfSQD`B=:*+_0uZnCOQ-#FIT;h@;`/Q&:::LqY!Te3Qs<(cUklnMYNBnmN\\?%Cg/V\\Wn@6e40+bK\"[1S3g<mtDfQ;bHc;tBa!6.#X9sU@b<HN6I5kL8Vp)K==V1hU_:_htGb^S76-8ghES2IZArT!Vb1)m!@f6VH5]s\\7_.&%N_8#d;*I?@p\\+OHUR`QbI4e5!Q2T1HVJ?U1.V,rQ`(3-\"X/!L^XNC:lt-`!c#Khnd3PLOP+Rk#PU'Y?]Rm6!pqBG^;<qJ\\M(;JD?L,9-mf8@/C>bN%)9l;u_n9_OIt]>.F_Wd/%[&rIe#o!W:6]mJ-/NQ$(Y_&N22gfI&>H+`4.kEg&<0P=YfB[Kitj\"`Wq4!T9!'^_p29=N(g>0suglj'eTE)F[?/l5=&&#MobS[+=LBRsh]d/>=LR;dT<.[AU_DH[\\t;R#oZIc]7U4jo0_@OB7PjQ[mAc8D/.4[]kSm`lJLBJqmJL8)5]:pP#6Og0iK2f@3r4;e/MMd79O]Y3/]W1T7WTb0)eha,_k?q#%-SSl]#W@#aXlAnlQLf<;<TmTa(QmNje^Xq76oZ.Q'0iqHA:qB,CH76YhM?q?0`.jW8ZTrj=S%Y1ffeH&9e$`>J4T+U=S7BQcAVkh^&PTi\\r1#o?b,b2O'`Zu.LuVXa_.?N'@?L6-#5+g@co]C`mHV\\Z!\\CrYF#oL`isMVZYiGjKGcS\"<EWsRY1n8l7MstIQNXM)t.11Y53pgG=SVUB27Jsb:1aN\\^Y)VlnXK<B:F=H60kYsPM+bD@h42AIqqg5^!>t]W-G2V0g?!B1Z8cpjRHT<q<HEi,OWV%RV0<D,%bT'5tX5],S):?r:ooL%7&184_JJ%cK7.09ACN.W]2)3N#X)PaD]:.2\"jW&=pcDQ@LMjjZ\\1unncJ\\cb>TR9AjA>bQpCEVA6:Z;-fqBLN-'TClHb+AMP<'MR2q(Q_!+tNXTPUhkeIY_doFia/IIf*p%b<u;,T>*JN-%Vg^dnnu,.rd6Hn'<=Dms=$;S`Ph+^/O7NLbRL<nVUG-Yo[6PnQ4PU/&K64RL_3C?t+d:0Y(TdQ:UGdLf'Ci*_,%kndM]7h/&@EhmP1A5r<ndbL>@++iJ`,q-r]U7\"WM?rpMIu;kaq4EGL#3HusI8a/XrI2\";EF#2B-iK&,@%d'@oQrlW[FD[gV3@PLuGrsS*jU7!e^+fhTILl<^'I:2<+'[NqB,i=YiEbOlN\"+$m,%XVsdd7@1Ioc%\\t5C6nl/$DP_2XNT\\>ftE6qTscqLB?;1rjr,;D1^,sT6K`%q6Wcu28B+fo?Vt:)-4IakDk'r5B:03iH!Ns<$(u1fAkDD^#J!6]D!Asr\\Tf)e@JpU\\%d7\\V(H2f&ddV3LbpJ7d$Pfa'S]@VRt_YJ\".8ZG2l1h#Wr'\\Uk+nTJ.Uf?Seo3#/$rTJF1H!`tRu!qc=i``9[7/YuZZrUcQnYX_a.haPpM>S\"2cC+@:U@h\"H*s@YFP]RnlGp-[lVoS6UQP^Z)ES%@X\".hZW(a<W\\bF@_Xe7:O^j]pl6=5_uk<%56FTXO!\"g@.&h!&%(T(]EFQb0j\"7tab3o'(:XG&O\"sI4#l#SJ<DjM3hLgl\"*qmH6_-36f5g\"e,&66Q>tdeRnb\\4X$cNo$7)\\-\\mSE:1Vj>OZItBSKOiaC#3:5Ai!-!4\\T#G-_ko*CoLjo7-d=n^YqK+(hTSXD4Tb4S!+QgLo1.^d`fq$Dm!YQLmR<65*S,^JK$AAOYdm,UERFhVJMRQ++%.7X`EtOohqoEUlhRkn[P\"3NafN$ok0<bl]brUjI\"1;&:Zj<so@[bt(G8ms@/bbsM\\aR,2fJ]4-&WNl=g29ds'j8irr:dLr;X>!kKTF0B]4P=B@!,3G7MC_PL&AB>eFUhP(g5,qrHd5B7B@LN-@Man=s.THnaU:GMX%K]_;I,0k85IpHSF`F.JmclfJ-Ide,j/~>" };
  var EVENT = { name: 'Vending Summit 2027', date: '12.06.2027', dateLong: 'Samstag, 12. Juni 2027', entry: 'ab 8:30 Uhr', place: 'Dorfstraße 80/81, 19348 Düpow' };

  var WR = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500], WB = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,0,278,556,500,1000,556,556,333,1000,667,333,1000,0,611,0,0,278,278,500,500,350,556,1000,333,1000,556,333,944,0,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];
  var MAP = { 8364: 128, 8222: 132, 8220: 147, 8221: 148, 8211: 150, 8212: 151, 8226: 149, 8230: 133, 8217: 146, 8216: 145, 8722: 45, 160: 32, 8201: 32, 8239: 32 };

  function code(ch) { var c = ch.charCodeAt(0); if (MAP[c] !== undefined) return MAP[c]; return c > 255 ? 63 : c; }
  function esc(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = code(s[i]);
      if (c < 32) continue;
      if (c === 40 || c === 41 || c === 92) out += '\\' + String.fromCharCode(c);
      else if (c < 128) out += String.fromCharCode(c);
      else out += '\\' + ('00' + c.toString(8)).slice(-3);
    }
    return out;
  }
  function textW(s, size, bold) {
    var t = bold ? WB : WR, w = 0;
    for (var i = 0; i < s.length; i++) { var c = code(s[i]); if (c >= 32) w += t[c - 32] || 556; }
    return (w * size) / 1000;
  }
  function rgb(hex) {
    hex = hex.replace('#', '');
    return [0, 2, 4].map(function (i) { return (parseInt(hex.substr(i, 2), 16) / 255).toFixed(3); }).join(' ');
  }
  var n2 = function (v) { return (Math.round(v * 100) / 100).toString(); };

  function Doc() { this.pages = []; this.imgs = []; this.W = 595.28; this.H = 841.89; }
  Doc.prototype.page = function () { this.c = []; this.pages.push(this.c); return this; };
  /* Graustufen-Bild (Flate + ASCII85) an x/y (oben links) mit Breite w; Höhe aus dem Seitenverhältnis */
  Doc.prototype.image = function (x, y, w, img) {
    var k = this.imgs.indexOf(img);
    if (k < 0) { this.imgs.push(img); k = this.imgs.length - 1; }
    var h = (w * img.h) / img.w;
    this.c.push('q ' + n2(w) + ' 0 0 ' + n2(h) + ' ' + n2(x) + ' ' + n2(this.H - y - h) + ' cm /Im' + (k + 1) + ' Do Q');
    return h;
  };
  Doc.prototype.y = function (y) { return n2(this.H - y); };
  Doc.prototype.rect = function (x, y, w, h, o) {
    o = o || {};
    var c = this.c, r = Math.min(o.r || 0, w / 2, h / 2), Y = this.H - y - h;
    if (o.fill) c.push(rgb(o.fill) + ' rg');
    if (o.stroke) c.push(rgb(o.stroke) + ' RG ' + n2(o.lw || 1) + ' w');
    if (!r) c.push([x, Y, w, h].map(n2).join(' ') + ' re');
    else {
      var k = 0.5523 * r, x2 = x + w, y2 = Y + h;
      c.push(n2(x + r) + ' ' + n2(Y) + ' m', n2(x2 - r) + ' ' + n2(Y) + ' l',
        [x2 - r + k, Y, x2, Y + r - k, x2, Y + r].map(n2).join(' ') + ' c', n2(x2) + ' ' + n2(y2 - r) + ' l',
        [x2, y2 - r + k, x2 - r + k, y2, x2 - r, y2].map(n2).join(' ') + ' c', n2(x + r) + ' ' + n2(y2) + ' l',
        [x + r - k, y2, x, y2 - r + k, x, y2 - r].map(n2).join(' ') + ' c', n2(x) + ' ' + n2(Y + r) + ' l',
        [x, Y + r - k, x + r - k, Y, x + r, Y].map(n2).join(' ') + ' c', 'h');
    }
    c.push(o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S');
    return this;
  };
  Doc.prototype.circle = function (cx, cy, r, fill) {
    var k = 0.5523 * r, Y = this.H - cy, c = this.c;
    c.push(rgb(fill) + ' rg', n2(cx + r) + ' ' + n2(Y) + ' m',
      [cx + r, Y + k, cx + k, Y + r, cx, Y + r].map(n2).join(' ') + ' c', [cx - k, Y + r, cx - r, Y + k, cx - r, Y].map(n2).join(' ') + ' c',
      [cx - r, Y - k, cx - k, Y - r, cx, Y - r].map(n2).join(' ') + ' c', [cx + k, Y - r, cx + r, Y - k, cx + r, Y].map(n2).join(' ') + ' c', 'f');
    return this;
  };
  Doc.prototype.line = function (x1, y1, x2, y2, o) {
    o = o || {};
    this.c.push(rgb(o.color || '#E4E4E8') + ' RG ' + n2(o.lw || 0.8) + ' w ' + (o.dash ? '[' + o.dash.join(' ') + '] 0 d ' : '[] 0 d ') +
      n2(x1) + ' ' + this.y(y1) + ' m ' + n2(x2) + ' ' + this.y(y2) + ' l S [] 0 d');
    return this;
  };
  Doc.prototype.text = function (x, y, s, o) {
    o = o || {};
    s = String(s == null ? '' : s);
    var size = o.size || 10, bold = !!o.bold;
    if (o.maxW) while (s.length > 3 && textW(s, size, bold) > o.maxW) s = s.slice(0, -2) + '…';
    var w = textW(s, size, bold);
    if (o.align === 'right') x -= w; else if (o.align === 'center') x -= w / 2;
    var cs = o.spacing ? n2(o.spacing) + ' Tc ' : '';
    this.c.push('BT ' + rgb(o.color || '#111113') + ' rg /' + (bold ? 'F2' : 'F1') + ' ' + n2(size) + ' Tf ' + cs + n2(x) + ' ' + this.y(y) + ' Td (' + esc(s) + ') Tj ' + (o.spacing ? '0 Tc ' : '') + 'ET');
    return w;
  };
  Doc.prototype.wrap = function (x, y, s, o) {
    var words = String(s).split(' '), line = '', lh = o.lh || (o.size || 10) * 1.4;
    for (var i = 0; i < words.length; i++) {
      var t = line ? line + ' ' + words[i] : words[i];
      if (textW(t, o.size || 10, o.bold) > o.maxW && line) { this.text(x, y, line, o); y += lh; line = words[i]; } else line = t;
    }
    if (line) { this.text(x, y, line, o); y += lh; }
    return y;
  };
  Doc.prototype.qr = function (x, y, size, data, color) {
    var Q = root.qrcode || (typeof require === 'function' ? require('./qrcode.js') : null);
    if (!Q) return;
    var q = Q(0, 'M'); q.addData(data); q.make();
    var n = q.getModuleCount(), m = size / n, c = this.c;
    c.push(rgb(color || '#111113') + ' rg');
    for (var r = 0; r < n; r++) {
      var start = -1;
      for (var col = 0; col <= n; col++) {
        var dark = col < n && q.isDark(r, col);
        if (dark && start < 0) start = col;
        if (!dark && start >= 0) { c.push([x + start * m, this.H - y - (r + 1) * m, (col - start) * m + 0.05, m + 0.05].map(n2).join(' ') + ' re'); start = -1; }
      }
    }
    c.push('f');
  };
  Doc.prototype.output = function (title) {
    var objs = [], self = this, np = this.pages.length, img0 = 5 + np * 2;
    var kids = this.pages.map(function (_, i) { return (5 + i * 2) + ' 0 R'; }).join(' ');
    var xo = this.imgs.length ? ' /XObject << ' + this.imgs.map(function (_, k) { return '/Im' + (k + 1) + ' ' + (img0 + k) + ' 0 R'; }).join(' ') + ' >>' : '';
    objs.push('<< /Type /Catalog /Pages 2 0 R >>');
    objs.push('<< /Type /Pages /Kids [' + kids + '] /Count ' + np + ' >>');
    objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    this.pages.forEach(function (c, i) {
      var stream = c.join('\n');
      objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + self.W + ' ' + self.H + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>' + xo + ' >> /Contents ' + (6 + i * 2) + ' 0 R >>');
      objs.push('<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream');
    });
    this.imgs.forEach(function (m) {
      objs.push('<< /Type /XObject /Subtype /Image /Width ' + m.w + ' /Height ' + m.h + ' /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter [/ASCII85Decode /FlateDecode] /Length ' + m.d.length + ' >>\nstream\n' + m.d + '\nendstream');
    });
    objs.push('<< /Title (' + esc(title || 'Vending Summit 2027') + ') /Producer (summit.spaetimat.com) >>');
    var out = '%PDF-1.4\n', offs = [];
    objs.forEach(function (o, i) { offs.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    var x = out.length;
    out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map(function (o) { return ('000000000' + o).slice(-10) + ' 00000 n \n'; }).join('');
    out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R /Info ' + objs.length + ' 0 R >>\nstartxref\n' + x + '\n%%EOF';
    return out;
  };

  /* ---------- Hilfen ---------- */
  var eur = function (n) { return Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'; };
  var r2 = function (n) { return Math.round(n * 100) / 100; };
  function today() { var d = new Date(); return ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + d.getFullYear(); }
  function brand(d, x, y) {
    var h = d.image(x, y - 2, 124, LOGO);
    d.text(x + 128, y + h - 3, '2027', { size: 10, bold: true, color: '#FF6200', spacing: 0.4 });
  }

  /* ---------- Proforma-Rechnung ---------- */
  function proforma(o) {
    var d = new Doc().page(), L = 56, R = 539, ink = '#111113', mut = '#6E6E76', or = '#FF6200';
    d.rect(0, 0, d.W, 6, { fill: or });
    brand(d, L, 40);
    d.text(R, 54, 'PROFORMA-RECHNUNG', { size: 17, bold: true, align: 'right' });
    d.text(R, 69, 'Keine Rechnung im Sinne des § 14 UStG', { size: 7.5, color: mut, align: 'right' });

    /* Absender + Empfänger */
    d.text(L, 128, SELLER.name + ' · ' + SELLER.street + ' · ' + SELLER.city, { size: 7, color: mut });
    d.line(L, 132, L + 236, 132, { color: '#D6D6DC', lw: 0.5 });
    var y = 148, rec = [o.company, (o.first + ' ' + o.last).trim(), o.street, ((o.zip || '') + ' ' + (o.city || '')).trim(), o.country && o.country !== 'Deutschland' ? o.country : ''].filter(Boolean);
    rec.forEach(function (l, i) { d.text(L, y, l, { size: 10.5, bold: i === 0, maxW: 240 }); y += 14.5; });

    /* Kopfdaten */
    var info = [['Proforma-Nr.', 'PF-' + o.order], ['Bestellnummer', o.order], ['Datum', o.date || today()], ['Zahlungsziel', o.paid ? 'bereits bezahlt' : '14 Tage'], ['Kunde', o.email]];
    if (o.vatId) info.push(['USt-IdNr. Kunde', o.vatId]);
    var iy = 126;
    info.forEach(function (r) { d.text(340, iy, r[0], { size: 8.5, color: mut }); d.text(R, iy, r[1], { size: 8.5, bold: true, align: 'right', maxW: 130 }); iy += 14; });

    /* Einleitung */
    y = Math.max(y, iy) + 26;
    d.text(L, y, 'Deine Bestellung für den ' + EVENT.name, { size: 14, bold: true });
    y = d.wrap(L, y + 18, EVENT.dateLong + ', Einlass ' + EVENT.entry + ' · ' + EVENT.place + '. Vielen Dank für deine Anmeldung! Diese Proforma-Rechnung dient zur Zahlung bzw. zur Vorlage in deiner Buchhaltung. Die endgültige Rechnung erhältst du nach Zahlungseingang.', { size: 9, color: '#3B3B40', maxW: R - L, lh: 13 });

    /* Tabelle */
    y += 14;
    var cols = { pos: L + 10, desc: L + 34, qty: 352, unit: 420, vat: 462, tot: R - 10 };
    d.rect(L, y, R - L, 24, { fill: '#F4F4F6', r: 5 });
    [['Pos.', cols.pos], ['Beschreibung', cols.desc]].forEach(function (h) { d.text(h[1], y + 15.5, h[0], { size: 8, bold: true, color: mut }); });
    d.text(cols.qty, y + 15.5, 'Menge', { size: 8, bold: true, color: mut, align: 'right' });
    d.text(cols.unit, y + 15.5, 'Einzelpreis', { size: 8, bold: true, color: mut, align: 'right' });
    d.text(cols.vat, y + 15.5, 'MwSt.', { size: 8, bold: true, color: mut, align: 'right' });
    d.text(cols.tot, y + 15.5, 'Netto', { size: 8, bold: true, color: mut, align: 'right' });
    y += 24;
    var rows = [], tierTxt = o.qty >= 4 ? 'Team-Preis' : o.qty >= 2 ? 'Duo-Preis' : 'Einzelpreis';
    rows.push([o.tname + '-Ticket ' + EVENT.name, tierTxt + ' · ' + EVENT.date + ', Düpow', o.qty, o.tnet / o.qty, '19 %', o.tnet]);
    if (o.disc) rows.push(['Rabattcode ' + (o.promo || ''), 'Rabatt auf die Tickets', 1, -o.disc, '19 %', -o.disc]);
    if (o.hotel && o.rooms) rows.push(['Hotel Deutscher Kaiser, Perleberg', '1 Nacht 12.–13.06.2027 · Doppelzimmer für 2 Personen', o.rooms, o.hnet / o.rooms, '7 %', o.hnet]);
    if (o.upQty) rows.push([o.tname + '-Ticket ' + EVENT.name + ' (Nachkauf)', 'über 30 % Dankeschön-Rabatt', o.upQty, o.upNet / o.upQty, '19 %', o.upNet]);
    rows.forEach(function (r, i) {
      d.text(cols.pos, y + 18, String(i + 1), { size: 9.5, color: mut });
      d.text(cols.desc, y + 18, r[0], { size: 9.5, bold: true, maxW: 280 });
      d.text(cols.desc, y + 31, r[1], { size: 8, color: mut, maxW: 280 });
      d.text(cols.qty, y + 18, String(r[2]), { size: 9.5, align: 'right' });
      d.text(cols.unit, y + 18, eur(r2(r[3])), { size: 9.5, align: 'right' });
      d.text(cols.vat, y + 18, r[4], { size: 9.5, align: 'right', color: mut });
      d.text(cols.tot, y + 18, eur(r[5]), { size: 9.5, bold: true, align: 'right' });
      y += rows.length > 3 ? 37 : 42; d.line(L, y, R, y);
    });

    /* Summen */
    var net = r2(o.tnet - (o.disc || 0) + (o.hnet || 0) + (o.upNet || 0)), v19 = r2(o.vat + (o.upVat || 0)), v7 = r2(o.vatH || 0), total = r2(net + v19 + v7);
    y += 18;
    var sx = 340;
    [['Zwischensumme netto', net], ['zzgl. 19 % MwSt.', v19]].concat(v7 ? [['zzgl. 7 % MwSt.', v7]] : []).forEach(function (r) {
      d.text(sx, y, r[0], { size: 9.5, color: '#3B3B40' }); d.text(cols.tot, y, eur(r[1]), { size: 9.5, align: 'right' }); y += 16;
    });
    y += 4;
    d.rect(sx - 12, y - 4, R - sx + 12, 34, { fill: '#111113', r: 7 });
    d.text(sx, y + 17, 'Gesamtbetrag', { size: 10.5, bold: true, color: '#FFFFFF' });
    d.text(cols.tot, y + 18, eur(total), { size: 15, bold: true, color: '#FF8A3D', align: 'right' });
    y += 58;

    /* Zahlung */
    if (o.paid) {
      d.rect(L, y, R - L, 46, { fill: '#E8F6EE', r: 8 });
      d.circle(L + 22, y + 23, 9, '#127A3A');
      d.line(L + 17.5, y + 23.5, L + 21, y + 27, { color: '#FFFFFF', lw: 1.8 }); d.line(L + 21, y + 27, L + 27, y + 19.5, { color: '#FFFFFF', lw: 1.8 });
      d.text(L + 40, y + 20, 'Bereits bezahlt, vielen Dank!', { size: 10.5, bold: true, color: '#127A3A' });
      d.text(L + 40, y + 34, 'Zahlung per ' + (o.payMethod || 'Online-Zahlung') + '. Du musst nichts weiter tun.', { size: 8.5, color: '#3B3B40', maxW: R - L - 60 });
      y += 66;
    } else {
      var t = o.transfer || {};
      var parts = t.parts && t.parts.length > 1 ? t.parts : null;
      var bh = parts ? 128 : 112;
      d.rect(L, y, R - L, bh, { fill: '#FFF8EC', stroke: '#F5DDB0', lw: 0.8, r: 8 });
      d.text(L + 18, y + 24, 'Bitte überweise ' + eur(t.amount != null ? t.amount : total) + ' an:', { size: 11, bold: true });
      var by = y + 44, bank = [['Empfänger', t.holder || SELLER.name], ['IBAN', t.iban || '(wird nach Bestellung angezeigt)'], ['BIC', t.bic || ''], ['Verwendungszweck', t.reference || o.order]];
      bank.forEach(function (b) { if (!b[1]) return; d.text(L + 18, by, b[0], { size: 8.5, color: mut }); d.text(L + 130, by, b[1], { size: 9.5, bold: true }); by += 15; });
      d.text(R - 18, y + 24, 'Wichtig: Verwendungszweck', { size: 7.5, bold: true, color: '#8A5A00', align: 'right' });
      d.text(R - 18, y + 35, 'genau so angeben', { size: 7.5, color: '#8A5A00', align: 'right' });
      if (parts) d.text(L + 18, y + bh - 12, 'Gesamtbetrag in einer Überweisung: ' + parts.map(function (p) { return p.label + ' ' + eur(p.amount); }).join(' + '), { size: 8, color: '#8A5A00', maxW: R - L - 36 });
      y += bh + (parts ? 14 : 20);
    }
    d.wrap(L, y, 'Dein Ticket mit QR-Code ist bereits gültig. Beim Einlass sehen wir automatisch, ob die Zahlung eingegangen ist. Fragen? ' + SELLER.mail, { size: 8.5, color: mut, maxW: R - L, lh: 12 });

    /* Fuß */
    var fy = 770;
    d.line(L, fy, R, fy, { color: '#E4E4E8' });
    var foot = [
      [SELLER.name, SELLER.street, SELLER.city],
      ['Tel. ' + SELLER.phone, SELLER.mail, SELLER.web],
      [SELLER.register, 'Geschäftsführer: ' + SELLER.ceo, SELLER.vatId ? 'USt-IdNr.: ' + SELLER.vatId : '']
    ];
    foot.forEach(function (col, i) { col.forEach(function (l, j) { if (l) d.text(L + i * 170, fy + 16 + j * 11, l, { size: 7.2, color: mut, bold: j === 0 && i === 0 }); }); });
    return d.output('Proforma-Rechnung ' + o.order);
  }

  /* ---------- Tickets (3 pro Seite) ---------- */
  function tickets(o) {
    var d = new Doc(), list = o.tickets || [], per = 3, L = 40, w = 515, h = 222, gap = 26;
    list.forEach(function (t, i) {
      if (i % per === 0) {
        d.page();
        brand(d, L, 30);
        d.text(L + w, 44, 'Bestellung ' + o.order, { size: 9, bold: true, align: 'right' });
        d.text(L + w, 56, 'Bitte den QR-Code beim Einlass zeigen (Handy oder Ausdruck).', { size: 7.5, color: '#6E6E76', align: 'right' });
      }
      var y = 80 + (i % per) * (h + gap), vip = o.type === 'vip', acc = vip ? '#D8A94B' : '#FF6200';
      d.rect(L, y, w, h, { fill: '#15110E', r: 16 });
      var sx = L + w - 172;
      d.rect(sx - 20, y, 192, h, { fill: '#FFFFFF', stroke: '#DADADF', lw: 1, r: 16 });
      d.rect(sx - 22, y, 22, h, { fill: '#15110E' });
      d.line(sx, y + 10, sx, y + h - 10, { color: '#BDBDC4', lw: 1, dash: [4, 4] });
      d.circle(sx, y, 11, '#FFFFFF'); d.circle(sx, y + h, 11, '#FFFFFF');
      d.rect(L + 30, y + 20, 26, 3, { fill: acc });
      d.text(L + 30, y + 38, (EVENT.name + ' · Ticket ' + t.idx + '/' + list.length).toUpperCase(), { size: 7.5, bold: true, color: '#B5AEA8', spacing: 1.2 });
      d.text(L + 30, y + 70, (o.tname + '-Ticket').toUpperCase(), { size: 28, bold: true, color: '#FFFFFF' });
      d.text(L + 30, y + 100, t.name || 'Name noch offen', { size: 14, bold: true, color: t.name ? '#FFFFFF' : '#9B948E', maxW: 280 });
      var f = [['DATUM', EVENT.date], ['EINLASS', EVENT.entry], ['ORT', 'Düpow']];
      f.forEach(function (x, j) { d.text(L + 30 + j * 98, y + 140, x[0], { size: 7, bold: true, color: '#8E8781', spacing: 1 }); d.text(L + 30 + j * 98, y + 155, x[1], { size: 10.5, bold: true, color: '#FFFFFF' }); });
      d.text(L + 30, y + 190, EVENT.place, { size: 8.5, color: '#B5AEA8' });
      if (vip) { d.rect(L + 270, y + 52, 46, 20, { fill: acc, r: 10 }); d.text(L + 293, y + 66, 'VIP', { size: 9, bold: true, color: '#15110E', align: 'center' }); }
      d.qr(sx + 26, y + 26, 120, t.code);
      d.text(sx + 86, y + 168, 'EINLASS-CODE', { size: 7.5, bold: true, color: '#6E6E76', align: 'center', spacing: 1.2 });
      d.text(sx + 86, y + 184, t.code, { size: 7.5, color: '#111113', align: 'center', maxW: 150 });
    });
    if (!list.length) d.page();
    return d.output('Tickets ' + o.order);
  }

  function download(name, pdf) {
    var blob = new Blob([pdf], { type: 'application/pdf' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
  }

  var api = { proforma: proforma, tickets: tickets, download: download, Doc: Doc, SELLER: SELLER, textW: textW };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.VSPDF = api;
})(typeof window !== 'undefined' ? window : this);
