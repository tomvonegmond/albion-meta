// The tab in the menu of every page. Its number comes from here, so an update of this folder changes it everywhere.
(function () { var n = document.querySelector('.site-nav'); if (!n) return; var a = document.createElement('a'); a.href = '/stratus/'; a.textContent = 'Stratus V.14'; if (location.pathname.indexOf('/stratus') === 0) a.setAttribute('aria-current', 'page'); n.appendChild(a) })()
