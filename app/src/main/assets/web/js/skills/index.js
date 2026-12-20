// Elenco delle abilità di Klark. Per aggiungerne una nuova:
// 1) crea un file in questa cartella con { id, match(u), run(m, u, api), followUp?, resume? }
// 2) importalo qui e aggiungilo all'elenco.

import weather from './weather.js';
import knowledge from './knowledge.js';
import news from './news.js';
import time from './timeinfo.js';
import math from './math.js';
import memory from './memory.js';
import phone from './phone.js';
import apps from './apps.js';
import system from './system.js';
import settings from './settings.js';
import random from './random.js';
import smalltalk from './smalltalk.js';
import conversation from './conversation.js';
import football from './football.js';
import mind from './mind.js';
import fun from './fun.js';
import lists from './lists.js';
import convert from './convert.js';
import translate from './translate.js';
import routines from './routines.js';
import wellness from './wellness.js';
import greet from './greet.js';

export const skills = [greet, routines, random, fun, lists, convert, translate, wellness, memory, phone, settings, system, apps, weather, football, time, math, news, conversation, smalltalk, mind, knowledge];
